exports.handler = async (event) => {
  const key = process.env.API_FOOTBALL_KEY;
  const headers = { "Content-Type": "application/json; charset=utf-8" };
  if (!key) return { statusCode: 503, headers, body: JSON.stringify({ message: "مفتاح API_FOOTBALL_KEY غير مضاف في إعدادات Netlify." }) };
  const date = event.queryStringParameters?.date || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { statusCode: 400, headers, body: JSON.stringify({ message: "صيغة التاريخ غير صحيحة." }) };
  try {
    const url = `https://v3.football.api-sports.io/fixtures?date=${encodeURIComponent(date)}&timezone=Asia%2FRiyadh`;
    const response = await fetch(url, { headers: { "x-apisports-key": key } });
    const data = await response.json();
    if (!response.ok || (data.errors && Object.keys(data.errors).length)) return { statusCode: response.status || 502, headers, body: JSON.stringify({ message: "مزود بيانات المباريات أعاد خطأ. تحقق من المفتاح أو حد الطلبات." }) };
    return { statusCode: 200, headers: { ...headers, "Cache-Control": "public, max-age=60", "Netlify-CDN-Cache-Control": "public, s-maxage=1200, stale-while-revalidate=300" }, body: JSON.stringify({ response: data.response || [], results: data.results || 0, date }) };
  } catch { return { statusCode: 502, headers, body: JSON.stringify({ message: "تعذر الاتصال بمزود بيانات المباريات." }) }; }
};
