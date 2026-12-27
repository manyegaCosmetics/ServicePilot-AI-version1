// Vercel Serverless Function entry point.
// Re-exports the existing Express application from root server.ts without
// duplicating routes or starting a standalone HTTP listener on Vercel.
import app from '../server.ts';

export default app;
