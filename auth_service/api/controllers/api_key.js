'use strict';

var jwtHelper = require('../helpers/jwt_helper.js');

var ApiKey = require('./ApiKeyService');

module.exports.get_all_api_keys = function get_all_api_keys (req, res, next) {
  ApiKey.get_all_api_keys(req.swagger.params, res, next);
};

module.exports.create_api_key = function create_api_key (req, res, next) {
  var decoded = jwtHelper.decode_jwt(jwtHelper.get_jwt_from_header(req));
  ApiKey.create_api_key(req.swagger.params, res, next, decoded.username);
};

module.exports.edit_api_key = function edit_api_key (req, res, next) {
  ApiKey.edit_api_key(req.swagger.params, res, next);
};

module.exports.delete_api_key = function delete_api_key (req, res, next) {
  ApiKey.delete_api_key(req.swagger.params, res, next);
};

module.exports.exchange_api_key = function exchange_api_key (req, res, next) {
  ApiKey.exchange_api_key(req.swagger.params, res, next);
};
