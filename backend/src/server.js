import dotenv from 'dotenv';
import app from './app.js';
import { connectDB } from './config/db.js';
import { startScheduler } from './jobs/scheduler.js';

dotenv.config();

const start = async () => {
  await connectDB();
  await startScheduler();
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
};

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});