// Carga .env antes que el resto de módulos (debe ser el primer import de index.js).
import fs from 'node:fs';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
