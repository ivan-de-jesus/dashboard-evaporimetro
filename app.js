const API_URL = "https://wild-surf-2296.lhiaelectric.workers.dev";

const MM_PER_PULSE = 0.254;

// ===============================
// ELEMENTOS DEL DOM
// ===============================

const siteSelect = document.getElementById("siteSelect");
const dateFilter = document.getElementById("dateFilter");
const refreshBtn = document.getElementById("refreshBtn");

//const etTotal = document.getElementById("etTotal");
//const pulsesTotal = document.getElementById("pulsesTotal");
//const etWindow = document.getElementById("etWindow");
const monthlyEt = document.getElementById("monthlyEt");
const dailyEt = document.getElementById("dailyEt");



const lastUpdate = document.getElementById("lastUpdate");
const recordCount = document.getElementById("recordCount");
const recordsTable = document.getElementById("recordsTable");


const downloadBtn = document.getElementById("downloadBtn");
const downloadMenu = document.getElementById("downloadMenu");
// ===============================
// VARIABLES GLOBALES
// ===============================

let etChart;
let pulseChart;

let downloadedRows = [];
let isFetching = false;

// ===============================
// FORMATO DE NÚMEROS
// ===============================

function formatNumber(value, decimals = 3) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "--";
  }

  return number.toFixed(decimals);
}

function formatInteger(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "--";
  }

  return Math.round(number).toString();
}

// ===============================
// FORMATO DE FECHA
// ===============================

function formatDate(dateString) {
  if (!dateString) {
    return "--";
  }

  const cleanDate = String(dateString)
    .replace("T", " ")
    .replace(".000Z", "")
    .replace("Z", "");

  const [datePart, timePart = "00:00:00"] = cleanDate.split(" ");

  const [year = "", month = "", day = ""] = datePart.split("-");

  const [
    hourRaw = "00",
    minute = "00",
    second = "00"
  ] = timePart.split(":");

  let hour = Number(hourRaw);

  if (!Number.isFinite(hour)) {
    return String(dateString);
  }

  const ampm = hour >= 12 ? "p.m." : "a.m.";

  hour = hour % 12;

  if (hour === 0) {
    hour = 12;
  }

  const hourText = String(hour).padStart(2, "0");

  return `${day}/${month}/${year}, ${hourText}:${minute}:${second} ${ampm}`;
}

// ===============================
// OBTENER FECHA YYYY-MM-DD
// ===============================

function getDatePart(dateString) {
  if (!dateString) {
    return "";
  }

  return String(dateString)
    .replace("T", " ")
    .replace(".000Z", "")
    .replace("Z", "")
    .split(" ")[0];
}

// ===============================
// FORMATO DE HORA PARA GRÁFICAS
// ===============================

function formatChartTime(dateString) {
  if (!dateString) {
    return "--";
  }

  const cleanDate = String(dateString)
    .replace("T", " ")
    .replace(".000Z", "")
    .replace("Z", "");

  const timePart = cleanDate.split(" ")[1] || "00:00:00";

  const [hourRaw = "00", minute = "00"] = timePart.split(":");

  let hour = Number(hourRaw);

  if (!Number.isFinite(hour)) {
    return "--";
  }

  const ampm = hour >= 12 ? "p.m." : "a.m.";

  hour = hour % 12;

  if (hour === 0) {
    hour = 12;
  }

  return `${hour}:${minute} ${ampm}`;
}

// ===============================
// CONVERTIR FECHA A TIMESTAMP
// ===============================

function parseDateValue(dateString) {
  if (!dateString) {
    return 0;
  }

  const normalized = String(dateString)
    .replace(" ", "T")
    .replace(".000Z", "");

  const timestamp = new Date(normalized).getTime();

  return Number.isFinite(timestamp) ? timestamp : 0;
}

// ===============================
// CONSULTAR API
// ===============================

async function fetchData() {
  if (isFetching) {
    return;
  }

  isFetching = true;

  const site = siteSelect.value;

  const url = `${API_URL}/?site=${site}&limit=1000&_=${Date.now()}`;

  refreshBtn.disabled = true;
  refreshBtn.textContent = "Actualizando...";

  recordsTable.innerHTML = `
    <tr>
      <td colspan="6">Actualizando datos...</td>
    </tr>
  `;

  try {
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      headers: {
        "Cache-Control": "no-cache",
        "Pragma": "no-cache"
      }
    });

    if (!response.ok) {
      throw new Error(`Error HTTP ${response.status}`);
    }

    const result = await response.json();

    console.log("URL consultada:", url);
    console.log("Respuesta API:", result);

    if (!result.success) {
      throw new Error(
        result.error || "No se pudieron cargar los datos"
      );
    }

    downloadedRows = Array.isArray(result.data)
      ? result.data
      : [];

    setDefaultDate(downloadedRows);
    applyDateFilter();

  } catch (error) {
    console.error("Error al consultar la API:", error);

    downloadedRows = [];

    resetDashboard();

    recordsTable.innerHTML = `
      <tr>
        <td colspan="6">
          Error al cargar datos: ${escapeHtml(error.message)}
        </td>
      </tr>
    `;

    updateCharts([]);

  } finally {
    isFetching = false;
    refreshBtn.disabled = false;
    refreshBtn.textContent = "Actualizar";
  }
}

// ===============================
// CALCULAR ET MENSUAL
// ===============================

function calculateMonthlyEt(allRows, selectedDate) {
  if (!selectedDate) {
    monthlyEt.textContent = "-- mm";
    return {
      pulses: 0,
      et: 0
    };
  }

  const [selectedYear, selectedMonth] = selectedDate.split("-");

  const totalMonthlyPulses = allRows.reduce((total, row) => {
    const rowDate = getDatePart(row.fecha);
    const [rowYear, rowMonth] = rowDate.split("-");

    if (rowYear !== selectedYear || rowMonth !== selectedMonth) {
      return total;
    }

    const pulses = Number(row.pulses_window);

    if (!Number.isFinite(pulses) || pulses < 0) {
      return total;
    }

    return total + pulses;
  }, 0);

  const estimatedMonthlyEt = totalMonthlyPulses * MM_PER_PULSE;

  monthlyEt.textContent =
    `${formatNumber(estimatedMonthlyEt, 3)} mm`;

  return {
    pulses: totalMonthlyPulses,
    et: estimatedMonthlyEt
  };
}

// ===============================
// SELECCIONAR FECHA MÁS RECIENTE
// ===============================

function setDefaultDate(rows) {
  if (dateFilter.value || !rows.length) {
    return;
  }

  const sortedRows = [...rows].sort((a, b) => {
    return parseDateValue(b.fecha) - parseDateValue(a.fecha);
  });

  const latestDate = getDatePart(sortedRows[0].fecha);

  if (latestDate) {
    dateFilter.value = latestDate;
  }
}

// ===============================
// FILTRAR POR FECHA
// ===============================

function applyDateFilter() {
  const selectedDate = dateFilter.value;

  if (!selectedDate) {
    renderDashboard(downloadedRows);
    return;
  }

  const filteredRows = downloadedRows.filter(row => {
    return getDatePart(row.fecha) === selectedDate;
  });

  renderDashboard(filteredRows);
}

// ===============================
// CALCULAR ET DIARIA
// ===============================

function calculateDailyEt(rows) {
  const totalDailyPulses = rows.reduce((total, row) => {
    const pulses = Number(row.pulses_window);

    if (!Number.isFinite(pulses) || pulses < 0) {
      return total;
    }

    return total + pulses;
  }, 0);

  const estimatedDailyEt = totalDailyPulses * MM_PER_PULSE;

  dailyEt.textContent =
    `${formatNumber(estimatedDailyEt, 3)} mm/día`;

  return {
    pulses: totalDailyPulses,
    et: estimatedDailyEt
  };
}

function renderDashboard(rows) {
  recordCount.textContent =
    `${rows.length} ${rows.length === 1 ? "registro" : "registros"}`;

  const selectedDate = dateFilter.value;

  calculateMonthlyEt(downloadedRows, selectedDate);

  if (!rows.length) {
    resetDashboard();

    calculateMonthlyEt(downloadedRows, selectedDate);

    recordsTable.innerHTML = `
      <tr>
        <td colspan="6">
          No hay registros para esta ubicación y fecha.
        </td>
      </tr>
    `;

    updateCharts([]);
    return;
  }

  const sortedRows = [...rows].sort((a, b) => {
    return parseDateValue(b.fecha) - parseDateValue(a.fecha);
  });

  const latest = sortedRows[0];

  //etTotal.textContent =
  //  `${formatNumber(latest.et_mm_total, 3)} mm`;

  // pulsesTotal.textContent =
  //   formatInteger(latest.pulses_total);

  // etWindow.textContent =
  //   `${formatNumber(latest.et_mm_window, 3)} mm`;

  lastUpdate.textContent =
    formatDate(latest.fecha);

  calculateDailyEt(sortedRows);
  renderTable(sortedRows);
  updateCharts(sortedRows);
}

// ===============================
// REINICIAR DASHBOARD
// ===============================

function resetDashboard() {
  //etTotal.textContent = "-- mm";
  monthlyEt.textContent = "-- mm";
  dailyEt.textContent = "-- mm/día";

  lastUpdate.textContent = "Sin datos";
  recordCount.textContent = "0 registros";
}
// ===============================
// RENDERIZAR TABLA
// ===============================

function renderTable(rows) {
  recordsTable.innerHTML = rows.map(row => `
    <tr>
      <td>${escapeHtml(formatDate(row.fecha))}</td>
      <td>${escapeHtml(row.device_id ?? "--")}</td>
      <td>${formatInteger(row.pulses_total)}</td>
      <td>${formatNumber(row.et_mm_total, 3)}</td>
      <td>${formatInteger(row.pulses_window)}</td>
      <td>${formatNumber(row.et_mm_window, 3)}</td>
    </tr>
  `).join("");
}

// ===============================
// ACTUALIZAR GRÁFICAS
// ===============================

function updateCharts(rows) {
  const selectedDate = dateFilter.value;

  // ===============================
  // GRÁFICA 1: ET DIARIA DEL MES
  // ===============================

  const dailyEtRows = getDailyEtForSelectedMonth(downloadedRows, selectedDate);

  const etLabels = dailyEtRows.map((row) => {
    const [year, month, day] = row.date.split("-");
    return `${day}/${month}`;
  });

  const etData = dailyEtRows.map((row) => {
    return Number(row.et.toFixed(3));
  });

  // ===============================
  // GRÁFICA 2: PULSOS DEL DÍA
  // ===============================

  const ordered = [...rows].sort((a, b) => {
    return parseDateValue(a.fecha) - parseDateValue(b.fecha);
  });

  const pulseLabels = ordered.map(row =>
    formatChartTime(row.fecha)
  );

  const pulseData = ordered.map(row => {
    const value = Number(row.pulses_window);
    return Number.isFinite(value) ? value : 0;
  });

  if (etChart) {
    etChart.destroy();
  }

  if (pulseChart) {
    pulseChart.destroy();
  }

  const etCtx = document.getElementById("etChart");
  const pulseCtx = document.getElementById("pulseChart");

  if (!etCtx || !pulseCtx) {
    console.error("No se encontraron los elementos canvas.");
    return;
  }

  etChart = new Chart(etCtx, {
    type: "line",
    data: {
      labels: etLabels,
      datasets: [
        {
          label: "ET diaria acumulada (mm)",
          data: etData,
          tension: 0.35,
          fill: true,
          pointRadius: dailyEtRows.length > 100 ? 0 : 3
        }
      ]
    },
    options: getChartOptions("mm")
  });

  pulseChart = new Chart(pulseCtx, {
    type: "bar",
    data: {
      labels: pulseLabels,
      datasets: [
        {
          label: "Pulsos por registro",
          data: pulseData
        }
      ]
    },
    options: getChartOptions("pulsos")
  });
}

// ===============================
// OPCIONES DE CHART.JS
// ===============================

function getChartOptions(unit) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: "index",
      intersect: false
    },
    plugins: {
      legend: {
        labels: {
          color: "#e5e7eb"
        }
      },
      tooltip: {
        callbacks: {
          label: context => {
            const value = context.raw ?? "--";

            return `${context.dataset.label}: ${value} ${unit}`;
          }
        }
      }
    },
    scales: {
      x: {
        ticks: {
          color: "#aab4c8",
          maxRotation: 45,
          minRotation: 0,
          autoSkip: true,
          maxTicksLimit: 12
        },
        grid: {
          color: "rgba(255,255,255,0.08)"
        }
      },
      y: {
        beginAtZero: true,
        ticks: {
          color: "#aab4c8",
           stepSize: 1,
    precision: 0
        },
        grid: {
          color: "rgba(255,255,255,0.08)"
        }
      }
    }
  };
}

// ===============================
// AGRUPAR ET DIARIA DEL MES
// ===============================

function getDailyEtForSelectedMonth(allRows, selectedDate) {
  if (!selectedDate) return [];

  const [selectedYear, selectedMonth] = selectedDate.split("-");

  const dailyMap = {};

  allRows.forEach((row) => {
    const rowDatePart = getDatePart(row.fecha);
    const [rowYear, rowMonth] = rowDatePart.split("-");

    if (rowYear !== selectedYear || rowMonth !== selectedMonth) {
      return;
    }

    const pulses = Number(row.pulses_window);

    if (!Number.isFinite(pulses) || pulses < 0) {
      return;
    }

    if (!dailyMap[rowDatePart]) {
      dailyMap[rowDatePart] = {
        date: rowDatePart,
        pulses: 0,
        et: 0
      };
    }

    dailyMap[rowDatePart].pulses += pulses;
    dailyMap[rowDatePart].et += pulses * MM_PER_PULSE;
  });

  return Object.values(dailyMap).sort((a, b) => {
    return new Date(a.date) - new Date(b.date);
  });
}

// ===============================
// ESCAPAR TEXTO HTML
// ===============================

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// ===============================
// EVENTOS
// ===============================

refreshBtn.addEventListener("click", fetchData);

dateFilter.addEventListener("change", applyDateFilter);

siteSelect.addEventListener("change", () => {
  dateFilter.value = "";
  downloadedRows = [];

  resetDashboard();
  updateCharts([]);
  fetchData();
});

// ===============================
// DESCARGA DE REGISTROS CSV
// ===============================

function getRowsByDownloadRange(range) {
  const now = new Date();

  if (range === "all") {
    return [...downloadedRows];
  }

  let startDate = new Date(now);

  if (range === "month") {
    startDate.setMonth(startDate.getMonth() - 1);
  }

  if (range === "three-months") {
    startDate.setMonth(startDate.getMonth() - 3);
  }

  return downloadedRows.filter((row) => {
    const rowDate = parseDateValue(row.fecha);
    return rowDate >= startDate && rowDate <= now;
  });
}

function convertRowsToCSV(rows) {
  const headers = [
  "Fecha",
  "Dispositivo",
  "Pulsos total",
  "ET total mm",
  "Pulsos ventana",
  "ET ventana mm"
];

  const csvRows = rows.map((row) => {
    return [
  formatDate(row.fecha),
  row.device_id ?? "",
  row.pulses_total ?? "",
  row.et_mm_total ?? "",
  row.pulses_window ?? "",
  row.et_mm_window ?? ""
]
  .map((value) => `"${String(value).replace(/"/g, '""')}"`)
  .join(",");
  });

  return [headers.join(","), ...csvRows].join("\n");
}

function downloadCSV(rows, range) {
  if (!rows.length) {
    alert("No hay registros para descargar en este rango.");
    return;
  }

  const csvContent = convertRowsToCSV(rows);
  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;"
  });

  const site = siteSelect.value || "sitio";

  const fileName = `evaporimetro_${site}_${range}_${new Date()
    .toISOString()
    .slice(0, 10)}.csv`;

  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);

  link.href = url;
  link.download = fileName;
  link.click();

  URL.revokeObjectURL(url);
}

// ===============================
// INICIO
// ===============================

fetchData();

// Actualización automática cada 60 segundos
setInterval(fetchData, 60000);


downloadBtn.addEventListener("click", () => {
  downloadMenu.classList.toggle("hidden");
});

downloadMenu.addEventListener("click", (event) => {
  const button = event.target.closest("button");

  if (!button) return;

  const range = button.dataset.range;
  const rows = getRowsByDownloadRange(range);

  downloadCSV(rows, range);

  downloadMenu.classList.add("hidden");
});

document.addEventListener("click", (event) => {
  const clickedInsideMenu = downloadMenu.contains(event.target);
  const clickedButton = downloadBtn.contains(event.target);

  if (!clickedInsideMenu && !clickedButton) {
    downloadMenu.classList.add("hidden");
  }
});