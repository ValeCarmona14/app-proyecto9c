// ============================================================
//  Servidor GraphQL de FitHábitos
//  Ejecuta:  npm start   →   http://localhost:4000/graphql
//  (En el navegador esa misma URL abre GraphiQL para probar consultas)
// ============================================================
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServer } = require('http');
const { createSchema, createYoga } = require('graphql-yoga');
const config = require('./config');
const { pool, prepararTablas } = require('./db');
const resolvers = require('./resolvers');

const typeDefs = fs.readFileSync(path.join(__dirname, 'schema.graphql'), 'utf8');

const yoga = createYoga({
  schema: createSchema({ typeDefs, resolvers }),
  graphqlEndpoint: '/graphql',
  graphiql: config.produccion ? false : { title: 'FitHábitos · GraphQL', defaultQuery: `{
  ping
  habitos(pagina: 1, por_pagina: 3) {
    total
    total_paginas
    items { id nombre categoria meta_diaria unidad usuario_id }
  }
}` },
  // En clase (desarrollo) cualquier origen puede llamar y se ve el error real.
  // En producción solo los orígenes permitidos y errores enmascarados.
  cors: { origin: config.produccion ? config.origenes : '*', methods: ['GET', 'POST', 'OPTIONS'] },
  maskedErrors: config.produccion,
});

/** IPs de la compu en la red, para escribirlas en la app del celular. */
function ipsLocales() {
  return Object.values(os.networkInterfaces()).flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
}

async function iniciar() {
  try {
    await pool.query('SELECT 1');
    await prepararTablas();
    console.log(`✔ Conectado a MySQL ${config.db.host}:${config.db.port} / ${config.db.database}`);
  } catch (e) {
    console.error(`✘ No se pudo conectar a MySQL (${config.db.host}:${config.db.port}): ${e.message}`);
    console.error('  ¿Está encendido MySQL en XAMPP? ¿El puerto es el correcto en src/config.js?');
  }

  createServer(yoga).listen(config.puerto, '0.0.0.0', () => {
    console.log(`🚀 GraphQL listo en http://localhost:${config.puerto}/graphql`);
    for (const ip of ipsLocales()) console.log(`   Desde el celular:  http://${ip}:${config.puerto}/graphql`);
  });
}

iniciar();
