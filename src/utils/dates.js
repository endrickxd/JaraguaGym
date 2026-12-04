function formatLocal(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function today() { return formatLocal(new Date()); }
function addDays(dateString, days) { const d = new Date(`${dateString}T12:00:00`); d.setDate(d.getDate() + days); return formatLocal(d); }
function daysBetween(from, to) { return Math.round((new Date(`${to}T12:00:00`) - new Date(`${from}T12:00:00`)) / 86400000); }
function monthRange(date = today()) { const d = new Date(`${date}T12:00:00`); const start = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`; const end = formatLocal(new Date(d.getFullYear(), d.getMonth()+1, 0)); return { start, end }; }
module.exports = { today, addDays, daysBetween, monthRange };
