const CACHE_TTL_MS = 10 * 60 * 1000;
const memoryCache = new Map();

const LEAGUE_IDS = {
  saudi: [307],
  england: [39],
  italy: [135],
  spain: [140],
  acl: [17, 988],
  ucl: [2]
};

async function safeParseJson(res) {
  const rawText = await res.text();
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  const trimmed = rawText.trim();
  const looksLikeHtml =
    contentType.includes("text/html") ||
    trimmed.startsWith("<!doctype") ||
    trimmed.startsWith("<html");

  if (looksLikeHtml) {
    throw new Error(`HTML_RESPONSE_${res.status}`);
  }

  try {
    return JSON.parse(rawText);
  } catch {
    throw new Error(`INVALID_JSON_${res.status}`);
  }
}

exports.handler = async (event) => {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  const key = (process.env.API_FOOTBALL_KEY || "").trim();
  if (!key) {
    return {
      statusCode: 503,
      headers,
      body: JSON.stringify({
        error: "MISSING_API_KEY",
        message: "مفتاح API_FOOTBALL_KEY غير مضبوط في Environment Variables داخل Netlify."
      })
    };
  }

  const date =
    event.queryStringParameters?.date ||
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({
        error: "INVALID_DATE",
        message: "صيغة التاريخ غير صحيحة. استخدم YYYY-MM-DD."
      })
    };
  }

  const leagueParam = (event.queryStringParameters?.league || "all").toLowerCase();
  const cacheKey = `${date}:${leagueParam}`;
  const cached = memoryCache.get(cacheKey);
  const now = Date.now();

  if (cached && now - cached.ts < CACHE_TTL_MS) {
    return {
      statusCode: 200,
      headers: {
        ...headers,
        "Cache-Control": "public, max-age=60",
        "Netlify-CDN-Cache-Control": "public, s-maxage=600, stale-while-revalidate=300",
        "X-Cache": "HIT"
      },
      body: JSON.stringify({
        response: cached.response,
        results: cached.response.length,
        date,
        cached: true
      })
    };
  }

  try {
    const targetIds = LEAGUE_IDS[leagueParam] || Object.values(LEAGUE_IDS).flat();
    const baseUrl = `https://v3.football.api-sports.io/fixtures?date=${encodeURIComponent(date)}&timezone=Asia%2FRiyadh`;

    const responses = await Promise.all(
      targetIds.map(async (id) => {
        const res = await fetch(`${baseUrl}&league=${id}`, {
          headers: {
            "x-apisports-key": key,
            "Accept": "application/json"
          }
        });

        const payload = await safeParseJson(res);

        if (!res.ok) {
          throw new Error(`API_HTTP_${res.status}`);
        }
        if (payload?.errors && typeof payload.errors === "object" && Object.keys(payload.errors).length) {
          const errMsg = Object.values(payload.errors).join(" | ");
          throw new Error(`API_ERROR: ${errMsg}`);
        }
        return Array.isArray(payload?.response) ? payload.response : [];
      })
    );

    const merged = responses.flat();
    memoryCache.set(cacheKey, { ts: now, response: merged });

    return {
      statusCode: 200,
      headers: {
        ...headers,
        "Cache-Control": "public, max-age=60",
        "Netlify-CDN-Cache-Control": "public, s-maxage=600, stale-while-revalidate=300",
        "X-Cache": "MISS"
      },
      body: JSON.stringify({
        response: merged,
        results: merged.length,
        date,
        cached: false
      })
    };
  } catch (err) {
    if (cached && Array.isArray(cached.response)) {
      return {
        statusCode: 200,
        headers: {
          ...headers,
          "X-Cache": "STALE"
        },
        body: JSON.stringify({
          response: cached.response,
          results: cached.response.length,
          date,
          stale: true,
          warning: "تعذر الاتصال الفوري بالمزود، تم عرض آخر بيانات محفوظة."
        })
      };
    }

    const msg = String(err?.message || "");
    const isHtml = msg.startsWith("HTML_RESPONSE_");
    const isRateLimit = /rate|limit|quota|429/i.test(msg);

    return {
      statusCode: isRateLimit ? 429 : 502,
      headers,
      body: JSON.stringify({
        error: isHtml ? "UPSTREAM_HTML" : isRateLimit ? "RATE_LIMIT" : "UPSTREAM_ERROR",
        message: isHtml
          ? "مزود البيانات أو الخادم أعاد صفحة HTML بدل JSON. تحقق من إعدادات Netlify Functions أو حالة المزود."
          : isRateLimit
          ? "تم الوصول إلى حد طلبات API المسموح حاليًا. يُعاد المحاولة تلقائيًا."
          : "تعذر جلب المباريات من مزود البيانات حاليًا."
      })
    };
  }
};
