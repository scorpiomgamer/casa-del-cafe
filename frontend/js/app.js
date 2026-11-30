const dateElement = document.getElementById('current-date');
const apiStatus = document.getElementById('api-status');
const apiMessage = document.getElementById('api-message');
const apiDot = document.getElementById('api-dot');
const checkButton = document.getElementById('check-api');

if (dateElement) {
  dateElement.textContent = new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'full'
  }).format(new Date());
}

async function checkApi() {
  apiStatus.textContent = 'Comprobando...';
  apiMessage.textContent = 'Consultando la API de Casa del Café.';
  apiDot.style.background = '#b7a18b';

  try {
    const response = await fetch('/api/health');
    if (!response.ok) throw new Error('El servidor respondió con un error.');
    const data = await response.json();
    apiStatus.textContent = 'Servidor conectado';
    apiMessage.textContent = data.message;
    apiDot.style.background = '#4c9b69';
  } catch (error) {
    apiStatus.textContent = 'Sin conexión';
    apiMessage.textContent = 'No fue posible conectar con el servidor.';
    apiDot.style.background = '#c45b4b';
  }
}

checkButton?.addEventListener('click', checkApi);
checkApi();
