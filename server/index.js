import mongoose from 'mongoose';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
await mongoose.connect(config.mongoUri);
createApp(config).listen(config.port, () => {
  process.stdout.write(`Canon API on http://localhost:${config.port} (${config.offlineMode ? 'offline' : 'online'} mode, CORS: ${config.clientUrl})\n`);
});
