'use strict';

/**
 * Unit tests for api/controllers/ApiKeyService.js
 *
 * Collaborators mocked: server/models/index.js, jwt_helper, node_funcs.
 * api_key_helper and lodash are real (pure in-process utilities).
 */

const { mockResponse } = require('./mocks/testHelpers.js');
const { mockModels, mockInstance } = require('./mocks/mockDatabase.js');
const apiKeyHelper = require('../../api/helpers/api_key_helper.js');

function loadService() {
  const models = mockModels();
  const jwtHelper = { create_api_key_token: jest.fn().mockReturnValue({ token: 'jwt.for.key', access_token_timeout: '3410s' }) };
  const log = { trace: jest.fn(), warning: jest.fn(), error: jest.fn(), info: jest.fn(), critical: jest.fn() };
  jest.doMock('../../server/models/index.js', function () { return models; });
  jest.doMock('../../api/helpers/jwt_helper.js', function () { return jwtHelper; });
  jest.doMock('../../node_funcs.js', function () { return { log: log }; });
  const service = require('../../api/controllers/ApiKeyService.js');
  return { service: service, models: models, jwtHelper: jwtHelper, log: log };
}

function keyRow(overrides) {
  const data = Object.assign({
    id: 1, description: 'my key', key_prefix: 'ing_mcp_Ab3d', key_hash: 'secret-hash',
    created_by: 'admin1', last_used_at: null, createdAt: 'c', updatedAt: 'u'
  }, overrides || {});
  const row = mockInstance(Object.assign({ toJSON: jest.fn().mockImplementation(function () { return Object.assign({}, data); }) }, data));
  return row;
}

function listArgs(overrides) {
  const args = {};
  ['limit', 'offset', 'order'].forEach(function (k) { args[k] = { value: undefined }; });
  Object.keys(overrides || {}).forEach(function (k) { args[k] = { value: overrides[k] }; });
  return args;
}

describe('ApiKeyService', function () {
  afterEach(function () {
    jest.resetModules();
    jest.clearAllMocks();
  });

  describe('get_all_api_keys', function () {
    it('lists newest first by default and never returns the hash', async function () {
      const ctx = loadService();
      ctx.models.ApiKey.findAndCountAll.mockResolvedValue({ count: 1, rows: [keyRow()] });
      const res = mockResponse();

      await ctx.service.get_all_api_keys(listArgs(), res, jest.fn());

      const query = ctx.models.ApiKey.findAndCountAll.mock.calls[0][0];
      expect(query.order).toBe('createdAt DESC');
      expect(query.attributes).not.toContain('key_hash');
      expect(query.limit).toBeUndefined();
      expect(query.offset).toBeUndefined();
      expect(res.status).toHaveBeenCalledWith(200);
      const body = res.json.mock.calls[0][0];
      expect(body.total).toBe(1);
      expect(body.results[0].key_hash).toBeUndefined();
      expect(body.results[0].description).toBe('my key');
    });

    it('leaves out fields without a value, because the Swagger 2.0 spec has no nullable type and validates responses', async function () {
      const ctx = loadService();
      ctx.models.ApiKey.findAndCountAll.mockResolvedValue({ count: 2, rows: [
        keyRow({ last_used_at: null, created_by: null }),
        keyRow({ id: 2, last_used_at: '2026-01-02T03:04:05.000Z', created_by: 'admin1' })
      ] });
      const res = mockResponse();

      await ctx.service.get_all_api_keys(listArgs(), res, jest.fn());

      const [unused, used] = res.json.mock.calls[0][0].results;
      expect(unused).not.toHaveProperty('last_used_at');
      expect(unused).not.toHaveProperty('created_by');
      expect(used).toMatchObject({ last_used_at: '2026-01-02T03:04:05.000Z', created_by: 'admin1' });
    });

    it('applies limit, offset and ASC order', async function () {
      const ctx = loadService();
      const res = mockResponse();

      await ctx.service.get_all_api_keys(listArgs({ limit: 5, offset: 10, order: 'ASC' }), res, jest.fn());

      const query = ctx.models.ApiKey.findAndCountAll.mock.calls[0][0];
      expect(query).toMatchObject({ limit: 5, offset: 10, order: 'createdAt ASC' });
    });

    it('answers 500 when the database fails', async function () {
      const ctx = loadService();
      ctx.models.ApiKey.findAndCountAll.mockRejectedValue(new Error('db down'));
      const res = mockResponse();

      await ctx.service.get_all_api_keys(listArgs(), res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(500);
      expect(ctx.log.error).toHaveBeenCalled();
    });
  });

  describe('create_api_key', function () {
    it('stores only the hash, returns the full key once and records the creator', async function () {
      const ctx = loadService();
      ctx.models.ApiKey.create.mockImplementation(function (values) { return Promise.resolve(keyRow(Object.assign({ id: 9 }, values))); });
      const res = mockResponse();

      await ctx.service.create_api_key({ data: { value: { description: '  Claude Desktop  ' } } }, res, jest.fn(), 'admin1');

      const stored = ctx.models.ApiKey.create.mock.calls[0][0];
      expect(stored).toMatchObject({ description: 'Claude Desktop', created_by: 'admin1' });
      expect(stored.key).toBeUndefined();
      expect(res.status).toHaveBeenCalledWith(201);
      const body = res.json.mock.calls[0][0];
      expect(body.key).toMatch(/^ing_mcp_/);
      expect(apiKeyHelper.hash(body.key)).toBe(stored.key_hash);
      expect(body.key.startsWith(stored.key_prefix)).toBe(true);
      expect(body.key_hash).toBeUndefined();
      expect(body.id).toBe(9);
    });

    it('does not log the key', async function () {
      const ctx = loadService();
      ctx.models.ApiKey.create.mockImplementation(function (values) { return Promise.resolve(keyRow(values)); });
      const res = mockResponse();

      await ctx.service.create_api_key({ data: { value: { description: 'd' } } }, res, jest.fn(), 'admin1');

      const key = res.json.mock.calls[0][0].key;
      expect(JSON.stringify(ctx.log.info.mock.calls)).not.toContain(key);
    });

    it.each([
      ['missing', undefined],
      ['empty', { description: '' }],
      ['blank', { description: '   ' }],
      ['not a string', { description: 5 }],
      ['too long', { description: 'x'.repeat(256) }]
    ])('rejects a %s description with 400', async function (name, data) {
      const ctx = loadService();
      const res = mockResponse();

      await ctx.service.create_api_key({ data: { value: data } }, res, jest.fn(), 'admin1');

      expect(res.status).toHaveBeenCalledWith(400);
      expect(ctx.models.ApiKey.create).not.toHaveBeenCalled();
    });

    it('accepts a description of exactly 255 characters', async function () {
      const ctx = loadService();
      ctx.models.ApiKey.create.mockImplementation(function (values) { return Promise.resolve(keyRow(values)); });
      const res = mockResponse();

      await ctx.service.create_api_key({ data: { value: { description: 'x'.repeat(255) } } }, res, jest.fn(), 'admin1');

      expect(res.status).toHaveBeenCalledWith(201);
    });

    it('answers 500 when the insert fails', async function () {
      const ctx = loadService();
      ctx.models.ApiKey.create.mockRejectedValue(new Error('db down'));
      const res = mockResponse();

      await ctx.service.create_api_key({ data: { value: { description: 'd' } } }, res, jest.fn(), 'admin1');

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('edit_api_key', function () {
    function editArgs(description) {
      return { api_key_id: { value: 1 }, data: { value: { description: description } } };
    }

    it('updates only the description and returns the key without hash', async function () {
      const ctx = loadService();
      const row = keyRow();
      ctx.models.ApiKey.findById.mockResolvedValue(row);
      const res = mockResponse();

      await ctx.service.edit_api_key(editArgs(' new text '), res, jest.fn());

      expect(row.update).toHaveBeenCalledWith({ description: 'new text' });
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json.mock.calls[0][0].key_hash).toBeUndefined();
    });

    it('answers 404 for an unknown key', async function () {
      const ctx = loadService();
      const res = mockResponse();

      await ctx.service.edit_api_key(editArgs('d'), res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('answers 400 for an invalid description', async function () {
      const ctx = loadService();
      const row = keyRow();
      ctx.models.ApiKey.findById.mockResolvedValue(row);
      const res = mockResponse();

      await ctx.service.edit_api_key(editArgs(''), res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(400);
      expect(row.update).not.toHaveBeenCalled();
    });

    it('answers 500 when the update fails', async function () {
      const ctx = loadService();
      const row = keyRow();
      row.update.mockRejectedValue(new Error('db down'));
      ctx.models.ApiKey.findById.mockResolvedValue(row);
      const res = mockResponse();

      await ctx.service.edit_api_key(editArgs('d'), res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('delete_api_key', function () {
    it('deletes the key and answers 204', async function () {
      const ctx = loadService();
      const row = keyRow();
      ctx.models.ApiKey.findById.mockResolvedValue(row);
      const res = mockResponse();

      await ctx.service.delete_api_key({ api_key_id: { value: 1 } }, res, jest.fn());

      expect(row.destroy).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(204);
    });

    it('answers 404 for an unknown key', async function () {
      const ctx = loadService();
      const res = mockResponse();

      await ctx.service.delete_api_key({ api_key_id: { value: 1 } }, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('answers 500 when the delete fails', async function () {
      const ctx = loadService();
      const row = keyRow();
      row.destroy.mockRejectedValue(new Error('db down'));
      ctx.models.ApiKey.findById.mockResolvedValue(row);
      const res = mockResponse();

      await ctx.service.delete_api_key({ api_key_id: { value: 1 } }, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('exchange_api_key', function () {
    const args = { data: { value: { api_key: 'ing_mcp_presented' } } };

    it('looks the key up by hash and returns a token for it', async function () {
      const ctx = loadService();
      const row = keyRow({ id: 4, description: 'Claude' });
      ctx.models.ApiKey.findOne.mockResolvedValue(row);
      const res = mockResponse();

      await ctx.service.exchange_api_key(args, res, jest.fn());

      expect(ctx.models.ApiKey.findOne).toHaveBeenCalledWith({ where: { key_hash: apiKeyHelper.hash('ing_mcp_presented') } });
      expect(ctx.jwtHelper.create_api_key_token).toHaveBeenCalledWith(4);
      expect(row.update).toHaveBeenCalledWith({ last_used_at: expect.any(Date) });
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ access_token: 'jwt.for.key', access_token_timeout: '3410s', key_id: 4, description: 'Claude' });
    });

    it('still returns the token when last_used_at cannot be saved', async function () {
      const ctx = loadService();
      const row = keyRow();
      row.update.mockRejectedValue(new Error('db busy'));
      ctx.models.ApiKey.findOne.mockResolvedValue(row);
      const res = mockResponse();

      await ctx.service.exchange_api_key(args, res, jest.fn());
      await new Promise(function (resolve) { setImmediate(resolve); });

      expect(res.status).toHaveBeenCalledWith(200);
      expect(ctx.log.warning).toHaveBeenCalled();
    });

    it('answers 401 for an unknown key and issues no token', async function () {
      const ctx = loadService();
      const res = mockResponse();

      await ctx.service.exchange_api_key(args, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ message: 'Invalid API key' });
      expect(ctx.jwtHelper.create_api_key_token).not.toHaveBeenCalled();
    });

    it('answers 500 when the lookup fails', async function () {
      const ctx = loadService();
      ctx.models.ApiKey.findOne.mockRejectedValue(new Error('db down'));
      const res = mockResponse();

      await ctx.service.exchange_api_key(args, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });
});
