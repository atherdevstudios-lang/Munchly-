import app from '../server/index.js';

// Vercel runs this file as an ESM serverless function and passes every /api request to Express.
// Relative imports keep the .js extension because Node ESM needs it at runtime.
export default app;
