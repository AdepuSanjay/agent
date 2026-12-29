const DEFAULT_GRAPH_URL = 'https://graph.facebook.com';
const DEFAULT_API_VERSION = 'v23.0';
const REQUEST_TIMEOUT_MS = 10000;

function configFrom(env) {
  return {
    baseUrl: String(env.WHATSAPP_API_BASE_URL || DEFAULT_GRAPH_URL).trim(),
    apiVersion: String(env.WHATSAPP_API_VERSION || '').trim(),
    phoneNumberId: String(env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    accessToken: String(env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    appSecret: String(env.WHATSAPP_APP_SECRET || '').trim(),
  };
}

function missingRequired(config) {
  return [
    !config.phoneNumberId && 'WHATSAPP_PHONE_NUMBER_ID',
    !config.accessToken && 'WHATSAPP_ACCESS_TOKEN',
  ].filter(Boolean);
}

function graphUrl(config, resource) {
  const base = new URL(config.baseUrl);
  if (base.protocol !== 'https:' || base.hostname !== 'graph.facebook.com' || base.port || base.username || base.password || base.search || base.hash) {
    throw new Error('Invalid WhatsApp Graph API base URL.');
  }

  const basePath = base.pathname.replace(/\/+$/, '');
  const versionInPath = basePath.match(/^\/(v\d+\.\d+)$/)?.[1];
  if (basePath && !versionInPath) throw new Error('Invalid WhatsApp Graph API base URL.');
  const version = config.apiVersion || versionInPath || DEFAULT_API_VERSION;
  if (!/^v\d+\.\d+$/.test(version)) throw new Error('Invalid WhatsApp Graph API version.');
  return new URL(`${version}/${resource}`, `${base.origin}/`);
}

function sanitizedMessage(message, config) {
  let result = String(message || 'Meta Graph API request failed.');
  for (const secret of [config.accessToken, config.appSecret]) {
    if (secret) result = result.split(secret).join('[redacted]');
  }
  return result.replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]').slice(0, 500);
}

function classifyError(code, subcode, message) {
  if (code === 190) return 'invalid_access_token';
  if (code === 10 || code === 200) return 'insufficient_permissions';
  if (code === 803) return 'incorrect_phone_number_id';
  if (code === 100 && (subcode === 33 || /unsupported get request|does not exist/i.test(message || ''))) {
    return 'phone_number_id_not_found_or_not_accessible';
  }
  return 'meta_api_error';
}

function metaErrorFields(payload, config) {
  const error = payload?.error || {};
  const numericCode = Number(error.code);
  const numericSubcode = Number(error.error_subcode);
  const code = Number.isFinite(numericCode) ? numericCode : null;
  const subcode = Number.isFinite(numericSubcode) ? numericSubcode : null;
  const message = sanitizedMessage(error.message, config);
  return {
    diagnosis: classifyError(code, subcode, message),
    error: { code, message },
  };
}

async function graphRequest(url, config, { method = 'GET', body, fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl(url, {
    method,
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  let payload = {};
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }
  return { response, payload };
}

function missingConfigurationResult(config, missing) {
  return {
    success: false,
    http_status: null,
    phone_number_id: config.phoneNumberId || null,
    diagnosis: 'missing_configuration',
    missing_environment_variables: missing,
    error: { code: null, message: 'Required WhatsApp environment variables are missing.' },
  };
}

export async function diagnoseWhatsAppCredentials(env = process.env, fetchImpl = globalThis.fetch) {
  const config = configFrom(env);
  const missing = missingRequired(config);
  if (missing.length) return missingConfigurationResult(config, missing);

  let url;
  try {
    url = graphUrl(config, `${encodeURIComponent(config.phoneNumberId)}?fields=id`);
  } catch (error) {
    return {
      success: false,
      http_status: null,
      phone_number_id: config.phoneNumberId,
      diagnosis: 'invalid_configuration',
      error: { code: null, message: sanitizedMessage(error.message, config) },
    };
  }

  try {
    const { response, payload } = await graphRequest(url, config, { fetchImpl });
    if (!response.ok) {
      return {
        success: false,
        http_status: response.status,
        phone_number_id: config.phoneNumberId,
        ...metaErrorFields(payload, config),
      };
    }
    if (String(payload.id || '') !== config.phoneNumberId) {
      return {
        success: false,
        http_status: response.status,
        phone_number_id: config.phoneNumberId,
        diagnosis: 'incorrect_phone_number_id',
        error: { code: null, message: 'Meta returned a different phone number ID.' },
      };
    }
    return { success: true, http_status: response.status, phone_number_id: config.phoneNumberId, diagnosis: 'connected', error: null };
  } catch {
    return {
      success: false,
      http_status: null,
      phone_number_id: config.phoneNumberId,
      diagnosis: 'network_error',
      error: { code: null, message: 'Could not reach the Meta Graph API.' },
    };
  }
}

export async function sendWhatsAppText({ to, message }, env = process.env, fetchImpl = globalThis.fetch) {
  const config = configFrom(env);
  const missing = missingRequired(config);
  if (missing.length) return missingConfigurationResult(config, missing);

  let url;
  try {
    url = graphUrl(config, `${encodeURIComponent(config.phoneNumberId)}/messages`);
  } catch (error) {
    return {
      success: false,
      http_status: null,
      phone_number_id: config.phoneNumberId,
      diagnosis: 'invalid_configuration',
      error: { code: null, message: sanitizedMessage(error.message, config) },
    };
  }

  try {
    const { response, payload } = await graphRequest(url, config, {
      method: 'POST',
      body: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: false, body: message },
      },
      fetchImpl,
    });
    if (!response.ok) {
      return {
        success: false,
        http_status: response.status,
        phone_number_id: config.phoneNumberId,
        ...metaErrorFields(payload, config),
      };
    }
    return {
      success: true,
      http_status: response.status,
      phone_number_id: config.phoneNumberId,
      message_id: payload.messages?.[0]?.id || null,
      error: null,
    };
  } catch {
    return {
      success: false,
      http_status: null,
      phone_number_id: config.phoneNumberId,
      diagnosis: 'network_error',
      error: { code: null, message: 'Could not reach the Meta Graph API.' },
    };
  }
}