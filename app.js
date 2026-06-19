const API_URL = "https://wild-surf-2296.lhiaelectric.workers.dev";

const siteSelect = document.getElementById("siteSelect");
const refreshBtn = document.getElementById("refreshBtn");

const etTotal = document.getElementById("etTotal");
const pulsesTotal = document.getElementById("pulsesTotal");
const etWindow = document.getElementById("etWindow");
const rate = document.getElementById("rate");
const lastUpdate = document.getElementById("lastUpdate");
const recordCount = document.getElementById("recordCount");
const recordsTable = document.getElementById("recordsTable");

let etChart;
let pulseChart;

function formatNumber(value, decimals = 3) {
  const number = Number(value);

  if (Number.isNaN(number)) return "--";

  return number.toFixed(decimals);
}

function formatDate(dateString) {
  if (!dateString) return "--";

  const cleanDate = String(dateString)
    .replace("T", " ")
    .replace(".000Z", "")
    .replace("Z", "");

  const [datePart, timePart = "00:00:00"] = cleanDate.split(" ");
  const [year, month, day] = datePart.split("-");
  const [hourRaw = "00", minute = "00", second = "00"] = timePart.split(":");

  let hour = Number(hourRaw);
  const ampm = hour >= 12 ? "p.m." : "a.m.";

  hour = hour % 12;
  if (hour === 0) hour = 12;

  const hourText = String(hour).padStart(2, "0");

  return `${day}/${month}/${year}, ${hourText}:${minute}:${second} ${ampm}`;
}

async function fetchData() {
  const site = siteSelect.value;

  const url = `${API_URL}/?site=${site}&limit=200&_=${Date.now()}`;

  refreshBtn.disabled = true;
  refreshBtn.textContent = "Actualizando...";

  recordsTable.innerHTML = `
    <tr>
      <td colspan="7">Actualizando datos...</td>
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

    const result = await response.json();

    console.log("URL consultada:", url);
    console.log("Respuesta API:", result);

    if (!result.success) {
      throw new Error(result.error || "No se pudieron cargar los datos");
    }

    const rows = result.data || [];

    renderDashboard(rows);

  } catch (error) {
    console.error(error);

    recordsTable.innerHTML = `
      <tr>
        <td colspan="7">Error al cargar datos: ${error.message}</td>
      </tr>
    `;

  } finally {
    refreshBtn.disabled = false;
    refreshBtn.textContent = "Actualizar";
  }
}

function renderDashboard(rows) {
  recordCount.textContent = `${rows.length} registros`;

  if (!rows.length) {
    etTotal.textContent = "-- mm";
    pulsesTotal.textContent = "--";
    etWindow.textContent = "-- mm";
    rate.textContent = "-- mm/h";
    lastUpdate.textContent = "Sin datos";

    recordsTable.innerHTML = `
      <tr>
        <td colspan="7">No hay registros para esta ubicación.</td>
      </tr>
    `;

    updateCharts([]);
    return;
  }

  const latest = rows[0];

  etTotal.textContent = `${formatNumber(latest.et_mm_total, 3)} mm`;
  pulsesTotal.textContent = latest.pulses_total;
  etWindow.textContent = `${formatNumber(latest.et_mm_window, 3)} mm`;
  rate.textContent = `${formatNumber(latest.rate_mm_h, 3)} mm/h`;
  lastUpdate.textContent = formatDate(latest.fecha);

  renderTable(rows);
  updateCharts(rows);
}

function renderTable(rows) {
  recordsTable.innerHTML = rows.map(row => `
    <tr>
      <td>${formatDate(row.fecha)}</td>
      <td>${row.device_id}</td>
      <td>${row.pulses_total}</td>
      <td>${formatNumber(row.et_mm_total, 3)}</td>
      <td>${row.pulses_window}</td>
      <td>${formatNumber(row.et_mm_window, 3)}</td>
      <td>${formatNumber(row.rate_mm_h, 3)}</td>
    </tr>
  `).join("");
}

function updateCharts(rows) {
  const ordered = [...rows].reverse();

  const labels = ordered.map(row => {
  if (!row.fecha) return "--";

  const cleanDate = String(row.fecha)
    .replace("T", " ")
    .replace(".000Z", "")
    .replace("Z", "");

  const timePart = cleanDate.split(" ")[1] || "00:00:00";
  const [hourRaw = "00", minute = "00"] = timePart.split(":");

  let hour = Number(hourRaw);
  const ampm = hour >= 12 ? "p.m." : "a.m.";

  hour = hour % 12;
  if (hour === 0) hour = 12;

  return `${hour}:${minute} ${ampm}`;
});

  const etData = ordered.map(row => Number(row.et_mm_total));
  const pulseData = ordered.map(row => Number(row.pulses_window));

  if (etChart) etChart.destroy();
  if (pulseChart) pulseChart.destroy();

  const etCtx = document.getElementById("etChart");
  const pulseCtx = document.getElementById("pulseChart");

  etChart = new Chart(etCtx, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "ET total (mm)",
          data: etData,
          tension: 0.35,
          fill: true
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
          label: "Pulsos ventana",
          data: pulseData
        }
      ]
    },
    options: getChartOptions("pulsos")
  });
}

function getChartOptions(unit) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        labels: {
          color: "#e5e7eb"
        }
      },
      tooltip: {
        callbacks: {
          label: context => `${context.dataset.label}: ${context.raw} ${unit}`
        }
      }
    },
    scales: {
      x: {
        ticks: {
          color: "#aab4c8"
        },
        grid: {
          color: "rgba(255,255,255,0.08)"
        }
      },
      y: {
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

refreshBtn.addEventListener("click", fetchData);
siteSelect.addEventListener("change", fetchData);

fetchData();

setInterval(fetchData, 60000);