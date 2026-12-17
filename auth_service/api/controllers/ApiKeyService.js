'use strict';
var util = require('util');
var _ = require('lodash');
var models = require('../../server/models/index.js');
const node_funcs = require('../../node_funcs.js');
const apiKeyHelper = require('../helpers/api_key_helper.js');
const jwtHelper = require('../helpers/jwt_helper.js');

const log = node_funcs.log;

const MAX_DESCRIPTION_LENGTH = 255;
// key_hash is never returned
const PUBLIC_ATTRIBUTES = ["id", "description", "key_prefix", "created_by", "last_used_at", "createdAt", "updatedAt"];

// The spec is Swagger 2.0, which has no nullable type and validates responses, so fields without a value are left out
function public_view(row) {
  return _.omitBy(_.pick(row.toJSON(), PUBLIC_ATTRIBUTES), _.isNil);
}

function clean_description(data) {
  const description = data && typeof data.description === 'string' ? data.description.trim() : '';
  return description.length > 0 && description.length <= MAX_DESCRIPTION_LENGTH ? description : null;
}

const INVALID_DESCRIPTION = `description is required and must be at most ${MAX_DESCRIPTION_LENGTH} characters.`;

// every handler answers 500 instead of leaving the request hanging when the database fails
function guarded(name, handler) {
  return async function(args, res, next, extra) {
    try {
      await handler(args, res, next, extra);
    } catch (err) {
      let msg = `${name} couldn't perform action.`;
      log.error(msg, util.inspect(err));
      res.status(500).json({message: msg});
    }
  };
}

exports.get_all_api_keys = guarded('get_all_api_keys', async function(args, res) {
  const queryParams = {
    attributes: PUBLIC_ATTRIBUTES,
    order: 'createdAt ' + (args.order.value === 'ASC' ? 'ASC' : 'DESC')
  };
  if (!_.isUndefined(args.limit.value)) {
    queryParams.limit = args.limit.value;
  }
  if (!_.isUndefined(args.offset.value)) {
    queryParams.offset = args.offset.value;
  }
  const result = await models.ApiKey.findAndCountAll(queryParams);
  res.status(200).json({"total": result.count, "results": result.rows.map(public_view)});
});

// username is the admin that creates the key (from their JWT)
exports.create_api_key = guarded('create_api_key', async function(args, res, next, username) {
  const description = clean_description(args.data.value);
  if (description === null) {
    res.status(400).json({message: INVALID_DESCRIPTION});
    return;
  }
  const generated = apiKeyHelper.generate();
  const row = await models.ApiKey.create({
    description: description,
    key_prefix: generated.prefix,
    key_hash: generated.hash,
    created_by: username
  });
  log.info(`API key created. id: ${row.id} created_by: ${username}`);
  // the only time the full key is ever returned
  res.status(201).json(Object.assign(public_view(row), {key: generated.key}));
});

exports.edit_api_key = guarded('edit_api_key', async function(args, res) {
  const row = await models.ApiKey.findById(args.api_key_id.value);
  if (!row) {
    res.status(404).json({message: `API key not found. Id: ${args.api_key_id.value}`});
    return;
  }
  const description = clean_description(args.data.value);
  if (description === null) {
    res.status(400).json({message: INVALID_DESCRIPTION});
    return;
  }
  await row.update({description: description});
  res.status(200).json(public_view(row));
});

exports.delete_api_key = guarded('delete_api_key', async function(args, res) {
  const row = await models.ApiKey.findById(args.api_key_id.value);
  if (!row) {
    res.status(404).json({message: `API key not found. Id: ${args.api_key_id.value}`});
    return;
  }
  await row.destroy();
  log.info(`API key deleted. id: ${args.api_key_id.value}`);
  res.status(204).json();
});

// Called by MCP servers only (the mcpServiceAuth security handler already checked the shared secret).
exports.exchange_api_key = guarded('exchange_api_key', async function(args, res) {
  const row = await models.ApiKey.findOne({where: {key_hash: apiKeyHelper.hash(args.data.value.api_key)}});
  if (!row) {
    log.warning("API key exchange refused: unknown key.");
    res.status(401).json({message: "Invalid API key"});
    return;
  }
  row.update({last_used_at: new Date()}).catch(function(err) {
    log.warning(`could not update last_used_at of API key ${row.id}`, util.inspect(err));
  });
  const tokens = jwtHelper.create_api_key_token(row.id);
  res.status(200).json({
    "access_token": tokens.token,
    "access_token_timeout": tokens.access_token_timeout,
    "key_id": row.id,
    "description": row.description
  });
});
