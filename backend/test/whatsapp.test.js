import assert from 'node:assert/strict';
import test from 'node:test';
import { diagnoseWhatsAppCredentials, sendWhatsAppText } from '../app/services/whatsapp.js';

const config = {
  WHATSAPP_API_BASE_URL: 'https://graph.facebook.com',
  WHATSAPP_API_VERSION: 'v23.0',
  WHATSAPP_PHONE_NUMBER_ID: '123456789012345',
  WHATSAPP_ACCESS_TOKEN: 'test-access-token',
  WHATSAPP_APP_SECRET: 'test-app-secret',
};

const response = (status, payload) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => payload,
});

test('diagnostics report missing credentials without calling Meta', async () => {
  let called = false;
  const result = await diagnoseWhatsAppCredentials({}, async () => { called = true; });
  assert.equal(called, false);
  assert.equal(result.diagnosis, 'missing_configuration');
  assert.deepEqual(result.missing_environment_variables, ['WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN']);
});

test('diagnostics classify invalid tokens and redact secrets from Meta messages', async () => {
  const result = await diagnoseWhatsAppCredentials(config, async () => response(401, {
    error: { code: 190, message: `Invalid token ${config.WHATSAPP_ACCESS_TOKEN} secret ${config.WHATSAPP_APP_SECRET}` },
  }));
  assert.equal(result.diagnosis, 'invalid_access_token');
  assert.equal(result.http_status, 401);
  assert.equal(result.error.code, 190);
  assert.doesNotMatch(JSON.stringify(result), /test-access-token|test-app-secret/);
});

test('diagnostics distinguish insufficient permissions and phone ID failures', async () => {
  const permissions = await diagnoseWhatsAppCredentials(config, async () => response(403, {
    error: { code: 10, message: 'Permission denied.' },
  }));
  const phoneId = await diagnoseWhatsAppCredentials(config, async () => response(400, {
    error: { code: 803, message: 'Object does not exist.' },
  }));
  const ambiguousPhoneId = await diagnoseWhatsAppCredentials(config, async () => response(400, {
    error: { code: 100, error_subcode: 33, message: 'Object does not exist or is inaccessible.' },
  }));
  assert.equal(permissions.diagnosis, 'insufficient_permissions');
  assert.equal(phoneId.diagnosis, 'incorrect_phone_number_id');
  assert.equal(ambiguousPhoneId.diagnosis, 'phone_number_id_not_found_or_not_accessible');
});

test('diagnostics request the configured phone number ID using the environment token', async () => {
  const result = await diagnoseWhatsAppCredentials(config, async (url, options) => {
    assert.equal(new URL(url).pathname, `/v23.0/${config.WHATSAPP_PHONE_NUMBER_ID}`);
    assert.equal(new URL(url).searchParams.get('fields'), 'id');
    assert.equal(options.headers.Authorization, `Bearer ${config.WHATSAPP_ACCESS_TOKEN}`);
    return response(200, { id: config.WHATSAPP_PHONE_NUMBER_ID });
  });
  assert.equal(result.success, true);
  assert.equal(result.diagnosis, 'connected');
  assert.equal(result.phone_number_id, config.WHATSAPP_PHONE_NUMBER_ID);
  assert.equal(Object.hasOwn(result, 'access_token'), false);
});

test('outbound sends only when called and uses the Meta messages API payload', async () => {
  const result = await sendWhatsAppText({ to: '15551234567', message: 'Test message' }, config, async (url, options) => {
    assert.equal(new URL(url).pathname, `/v23.0/${config.WHATSAPP_PHONE_NUMBER_ID}/messages`);
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, `Bearer ${config.WHATSAPP_ACCESS_TOKEN}`);
    assert.deepEqual(JSON.parse(options.body), {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '15551234567',
      type: 'text',
      text: { preview_url: false, body: 'Test message' },
    });
    return response(200, { messages: [{ id: 'wamid.test-message-id' }] });
  });
  assert.equal(result.success, true);
  assert.equal(result.message_id, 'wamid.test-message-id');
  assert.doesNotMatch(JSON.stringify(result), /test-access-token|test-app-secret/);
});