import './lib/env.ts';
import { createApp } from './app.ts';
import { startScheduler } from './lib/scheduler.ts';

const app = createApp();
startScheduler('*/10 * * * * *');

const PORT = process.env.PORT ?? 3001;
app.listen(PORT, () => {
  console.log(`MetaMate API listening on http://localhost:${PORT}`);
});
