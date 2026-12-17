'use strict';

var SwaggerExpress = require('swagger-express-mw');
var app = require('express')();
var cors = require('cors');
const env_config = require('./env_config.js');
var serverPort = env_config.PORT;
var SwaggerUi = require('swagger-tools/middleware/swagger-ui');
var interceptor = require('express-interceptor');
const securityHandlers = require('./api/helpers/security_handlers.js');
var redis = require('redis');
const path = require('path');
const node_funcs = require('./node_funcs.js');
var index = require('./server/models/index.js');
var Sequelize = require('sequelize');
var util = require('util');
const PUBLIC_PEM = env_config.PUBLIC_PEM;

// initialize Log Level
global.LogLevel = env_config.DEBUG;

// initialize logging 
const log = node_funcs.log;

// enable cors
app.use(cors());
app.options('*', cors());

app.use(interceptor(function (req, res) {
    return {
      isInterceptable: function() {
        let check = false;
        let apiPath = req.swagger ? req.swagger.apiPath : null;

        if (apiPath) {
          check = true;
        }

        log.trace(`isInterceptable url: ${req.url} apiPath: ${apiPath} method: ${req.method} check: ${check}`);

        return check;
      },
  
      intercept: function(body, send) {
        // req.swagger must exist since we checked it in isInterceptable()
        log.trace(`intercept apiPath: ${req.swagger.apiPath} method: ${req.method} statusCode: ${res.statusCode}`);
        // send response 
        send(body);
  
        let authorization_header = req.headers['authorization'] || req.headers['Authorization'] || '';
        let user_name = '';

        if (authorization_header.toLowerCase().startsWith('bearer')) {
          try {
            user_name = node_funcs.parse_username(authorization_header);
          } catch(err) {
            log.warning('failed to get user_name from JWT token', util.inspect(err));
          }            
        } else if (authorization_header.toLowerCase().startsWith('basic')) {
          user_name = req.params && req.params.user ? req.params.user : '';
        }

        let message = req.swagger.operation ? req.swagger.operation.description : '';
        let operation_id = req.swagger.operation ? req.swagger.operation.operationId : '';
        
        let log_entry = {
          'user_name': user_name,
          'service': 'auth_service'
        }      
  
        log_entry['event'] = operation_id;
      
        if (res.statusCode < 200 || res.statusCode >= 400) {
          log.error(message, log_entry);
        } else {
          log.info(message, log_entry);
        }
      }
    }
  }));

(async () => {
    try {
        await index.init_db(10);
    } catch(e) {
        log.error("Could not establish connection with MySQL.");
    }
})();

var config = {
  appRoot: __dirname // required config
};
config.swaggerSecurityHandlers = {
    ingenium_auth: securityHandlers.ingenium_auth,
    basicAuth: securityHandlers.basicAuth,
    mcpServiceAuth: securityHandlers.mcpServiceAuth
};


SwaggerExpress.create(config, function(err, swaggerExpress) {
  if (err) {throw err; }

  // Add swagger-ui (This must be before swaggerExpress.register)
  app.use(SwaggerUi(swaggerExpress.runner.swagger));


  // install middleware
  swaggerExpress.register(app);

  var port = process.env.PORT || serverPort;

  app.get('/', function(req, res){
    res.send('This is the auth-Z piece!!');
  });

  if(!module.parent) {
      log.info(`service is runing on port: ${port}`);
      app.listen(port);
  }
});

module.exports = app;
