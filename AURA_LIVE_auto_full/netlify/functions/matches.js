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

exports.handler = async (event) => {
  const key = process.env.API_FOOTBALL_KEY;
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*"
  };

  if (!key) {
    return {
      statusCode: 503,
      headers,
      body: JSON.stringify({
        message: "مفتاح API_FOOTBALL_KEY غير مضبوط في Environment Variables داخل Netlify."
      })
    };
  }

  const date = event.queryStringParameters?.date || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ message: "صيغة التاريخ غير صحيحة." })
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
          headers: { "x-apisports-key": key }
        });
        if (!res.ok) {
          throw new Error(`HTTP_${res.status}`);
        }
        const json = await res.json();
        if (json.errors && Object.keys(json.errors).length) {
          const errMsg = Object.values(json.errors).join(" | ");
          throw new Error(errMsg);
        }
        return Array.isArray(json.response) ? json.response : [];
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
    const isRateLimit = /rate|limit|quota|429/i.test(msg);
    return {
      statusCode: isRateLimit ? 429 : 502,
      headers,
      body: JSON.stringify({
        message: isRateLimit
          ? "تم الوصول إلى حد طلبات API المسموح حاليًا. يُعاد المحاولة تلقائيًا."
          : "تعذر جلب المباريات من مزود البيانات حاليًا."
      })
    };
  }
};
