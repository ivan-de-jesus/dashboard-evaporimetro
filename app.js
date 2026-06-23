const API_URL = "https://wild-surf-2296.lhiaelectric.workers.dev";

const MM_PER_PULSE = 0.254;

// ===============================
// ELEMENTOS DEL DOM
// ===============================

const siteSelect = document.getElementById("siteSelect");
const dateFilter = document.getElementById("dateFilter");
const refreshBtn = document.getElementById("refreshBtn");

const etTotal = document.getElementById("etTotal");
const pulsesTotal = document.getElementById("pulsesTotal");
const etWindow = document.getElementById("etWindow");
const dailyEt = document.getElementById("dailyEt");

const lastUpdate = document.getElementById("lastUpdate");
const recordCount = document.getElementById("recordCount");
const recordsTable = document.getElementById("recordsTable");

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

// ===============================
// RENDERIZAR DASHBOARD
// ===============================

function renderDashboard(rows) {
  recordCount.textContent =
    `${rows.length} ${rows.length === 1 ? "registro" : "registros"}`;

  if (!rows.length) {
    resetDashboard();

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

  etTotal.textContent =
    `${formatNumber(latest.et_mm_total, 3)} mm`;

  pulsesTotal.textContent =
    formatInteger(latest.pulses_total);

  etWindow.textContent =
    `${formatNumber(latest.et_mm_window, 3)} mm`;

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
  etTotal.textContent = "-- mm";
  pulsesTotal.textContent = "--";
  etWindow.textContent = "-- mm";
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
  const ordered = [...rows].sort((a, b) => {
    return parseDateValue(a.fecha) - parseDateValue(b.fecha);
  });

  const labels = ordered.map(row =>
    formatChartTime(row.fecha)
  );

  const etData = ordered.map(row => {
    const value = Number(row.et_mm_total);

    return Number.isFinite(value) ? value : null;
  });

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
      labels,
      datasets: [
        {
          label: "ET total (mm)",
          data: etData,
          tension: 0.35,
          fill: true,
          pointRadius: ordered.length > 100 ? 0 : 3
        }
      ]
    },
    options: getChartOptions("mm")
  });

  pulseChart = new Chart(pulseCtx, {
    type: "bar",
    data: {
      labels,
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
          color: "#aab4c8"
        },
        grid: {
          color: "rgba(255,255,255,0.08)"
        }
      }
    }
  };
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
// INICIO
// ===============================

fetchData();

// Actualización automática cada 60 segundos
setInterval(fetchData, 60000);