const dateElement = document.getElementById('current-date');
const apiStatus = document.getElementById('api-status');
const apiMessage = document.getElementById('api-message');
const apiDot = document.getElementById('api-dot');
const dbStatus = document.getElementById('db-status');
const dbMessage = document.getElementById('db-message');
const dbDot = document.getElementById('db-dot');
const checkButton = document.getElementById('check-api');

if (dateElement) {
  dateElement.textContent = new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'full'
  }).format(new Date());
}

async function checkApi() {
  apiStatus.textContent = 'Servidor: comprobando...';
  apiMessage.textContent = 'Consultando la API de Casa del Café.';
  apiDot.style.background = '#b7a18b';
  dbStatus.textContent = 'Base de datos: comprobando...';
  dbMessage.textContent = 'Consultando MariaDB.';
  dbDot.style.background = '#b7a18b';

  try {
    const [apiResponse, dbResponse] = await Promise.all([
      fetch('/api/health'),
      fetch('/api/db-health')
    ]);

    if (!apiResponse.ok) throw new Error('El servidor no respondió correctamente.');
    const apiData = await apiResponse.json();
    apiStatus.textContent = 'Servidor conectado';
    apiMessage.textContent = apiData.message;
    apiDot.style.background = '#4c9b69';

    if (dbResponse.ok) {
      const dbData = await dbResponse.json();
      dbStatus.textContent = 'Base de datos conectada';
      dbMessage.textContent = dbData.message;
      dbDot.style.background = '#4c9b69';
    } else {
      dbStatus.textContent = 'Base de datos sin conexión';
      dbMessage.textContent = 'Revisa el servicio MySQL/MariaDB y las credenciales.';
      dbDot.style.background = '#c45b4b';
    }
  } catch (error) {
    apiStatus.textContent = 'Servidor sin conexión';
    apiMessage.textContent = 'No fue posible conectar con el servidor.';
    apiDot.style.background = '#c45b4b';
    dbStatus.textContent = 'Base de datos no verificada';
    dbMessage.textContent = 'Primero debe estar disponible el servidor.';
    dbDot.style.background = '#b7a18b';
  }
}

checkButton?.addEventListener('click', checkApi);
checkApi();
