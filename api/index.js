module.exports = require("../server.js");
package.json
  vercel.json

  import express from 'express';
const app = express();

app.use(express.json());

app.get('/', (req, res) => {
  res.send('Mon serveur marche !');
});

// ... tes autres routes ici ...

export default app;
