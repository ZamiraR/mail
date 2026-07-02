// Cloudflare Pages Function: functions/api/assess.js
// Maps to the route /api/assess. Mirrors netlify/functions/assess.js so the same
// project can be deployed to either Netlify or Cloudflare Pages unchanged.
// The API key is read from the ANTHROPIC_API_KEY environment variable / secret
// configured in the Cloudflare Pages project settings — never hardcoded here.

// Haiku is small and cheap, so the rubric passed to it needs to be an explicit, item-specific
// checklist (see CRITERIA_1/2/3 in each item's HTML) rather than only a broad paragraph.
const MODEL = "claude-haiku-4-5-20251001";
const API_URL = "https://api.anthropic.com/v1/messages";

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { "Content-Type": "application/json" }
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return json({
      error: "ANTHROPIC_API_KEY environment variable is not set on this Cloudflare Pages project. " +
             "Add it under Settings -> Environment variables (as a Secret), then redeploy."
    }, 500);
  }

  let data;
  try {
    data = await request.json();
  } catch (e) {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const { itemTitle, competence, scenario, rubric, criteria, responses } = data;

  if (!rubric || !Array.isArray(rubric) || rubric.length === 0 || !responses) {
    return json({ error: "Missing rubric or responses" }, 400);
  }

  const rubricText = rubric.map(r => `- ${r.level}: ${r.text}`).join("\n");

  let criteriaText = "";
  if (criteria && Array.isArray(criteria.dimensions) && criteria.dimensions.length) {
    criteriaText = "\n\nЕГЖЕЙ-ТЕГЖЕЙЛІ КРИТЕРИЙЛЕР (әрқайсысын жеке бағала, содан кейін жалпы деңгейді осыған сүйеніп шығар):\n" +
      criteria.dimensions.map(d =>
        `• ${d.name}\n   - High: ${d.high}\n   - Intermediate: ${d.intermediate}\n   - Low: ${d.low}`
      ).join("\n");
    if (Array.isArray(criteria.hardRules) && criteria.hardRules.length) {
      criteriaText += "\n\nМІНДЕТТІ ЕРЕЖЕЛЕР (бұлар басқа кез келген критерийден басым, деңгейді төмендете алады):\n" +
        criteria.hardRules.map(r => `• ${r}`).join("\n");
    }
  }

  const responsesText = Object.entries(responses)
    .map(([k, v]) => `${k}: ${(v === undefined || v === null || v === "") ? "(бос / жауап берілмеген)" : v}`)
    .join("\n");

  const prompt = `Сен PISA 2029 MAIL (Медиа және Жасанды Интеллект Сауаттылығы) бағалауының мұғалім-бағалаушысысың.
Төмендегі оқушы жауабын берілген бағалау критерийіне (рубрикаға) сәйкес мұқият бағала.

ТАПСЫРМА: ${itemTitle || "(атауы жоқ)"}
БАҒАЛАНАТЫН ҚҰЗЫРЕТТІЛІК: ${competence || "(көрсетілмеген)"}
СЦЕНАРИЙ: ${scenario || "(сипатталмаған)"}

БАҒАЛАУ КРИТЕРИЙІ (үш деңгей, жалпы сипаттама):
${rubricText}
${criteriaText}

ОҚУШЫНЫҢ ЖАУАПТАРЫ:
${responsesText}

Нұсқаулық:
1. Егжей-тегжейлі критерийлер берілген болса (жоғарыда), әр критерийді ЖЕКЕ-ЖЕКЕ қара да, әрқайсысына ішінен Low/Intermediate/High деңгейін анықта.
2. Жалпы деңгейді осы критерийлердің басым көпшілігіне сүйеніп шығар: критерийлердің көбі High болса — жалпы деңгей High; көбі Intermediate болса — жалпы деңгей Intermediate; көбі Low немесе бос/таңдалмаған болса — жалпы деңгей Low.
3. МІНДЕТТІ ЕРЕЖЕЛЕР берілген болса, оларды әрдайым сақта — олар басқа критерийлерден басым және жалпы деңгейді төмендете алады, тіпті қалған критерийлер жақсы болса да.
4. Жауап толық болмаса немесе негізгі бөліктері жетіспесе, бұл "Low" дәрежесіне түсуі мүмкін екенін ескер.
5. МАҢЫЗДЫ — жауапты мұқият тексер: егер жауап (a) кездейсоқ таңбалардан, бір әріп/сөздің қайталануынан
   немесе мағынасыз мәтіннен тұрса (мысалы "asdasd", "................", "лол лол лол"), (b) тапсырмаға
   мүлдем қатысы жоқ, басқа тақырыпта немесе анық спам болса, немесе (c) сұрақтың/рубриканың мәтінін
   немесе тапсырма шартын жай көшіріп қойған болса — бұл жағдайлардың бәрінде МІНДЕТТІ ТҮРДЕ "Low" дәрежесін
   қой және reasons ішінде осыны нақты айт (мысалы: "Жауап тапсырмаға қатысы жоқ немесе мағынасыз көрінеді,
   сондықтан бағаланбады."). Бос немесе жоқ жауаптарды да "Low" деп бағала.
6. Тек нақты жауапта бар дәлелдерге сүйен, оқушының атынан болжам жасама. Оқушыға пайдасын тигізу үшін
   жомарттық танытпа — егер дәлел жеткіліксіз болса, төмен деңгей қой.
7. Жауабыңды ТЕК төмендегі JSON форматында, басқа мәтінсіз қайтар:

{"level": "Low" немесе "Intermediate" немесе "High", "reasons": ["қазақ тілінде қысқа себеп 1", "қысқа себеп 2", "қысқа себеп 3"]}

"reasons" өрісінде 2-4 қысқа, нақты, қазақ тіліндегі сөйлем болсын; мүмкіндігінше әрқайсысы нақты критерийге сілтеме жасасын (мыс. «Дерек көз сапасы бойынша...»). Жауап мағынасыз/қатысы жоқ болса, "reasons" ішінде дәл осы себепті бірінші орынға қой.`;

  let apiRes;
  try {
    apiRes = await fetch(API_URL, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 800,
        messages: [{ role: "user", content: prompt }]
      })
    });
  } catch (e) {
    return json({ error: "Claude API-ге сұраныс жіберу кезінде желі қатесі: " + e.message }, 502);
  }

  if (!apiRes.ok) {
    const errText = await apiRes.text();
    return json({ error: "Claude API error (" + apiRes.status + "): " + errText.slice(0, 300) }, 502);
  }

  const apiJson = await apiRes.json();
  const textBlock = (apiJson.content || []).map(c => c.text || "").join("\n");

  const match = textBlock.match(/\{[\s\S]*\}/);
  if (!match) {
    return json({ error: "Claude жауабынан JSON табылмады", raw: textBlock.slice(0, 300) }, 502);
  }

  let parsed;
  try {
    parsed = JSON.parse(match[0]);
  } catch (e) {
    return json({ error: "JSON өңдеу қатесі", raw: match[0].slice(0, 300) }, 502);
  }

  if (!["Low", "Intermediate", "High"].includes(parsed.level)) {
    parsed.level = "Low";
  }
  if (!Array.isArray(parsed.reasons)) {
    parsed.reasons = ["Автоматты түсіндірме қайтарылмады."];
  }

  return json({ level: parsed.level, reasons: parsed.reasons });
}

// Any method other than POST -> 405, matching the Netlify function's behaviour.
export async function onRequest(context) {
  if (context.request.method === "POST") {
    return onRequestPost(context);
  }
  return json({ error: "Method not allowed" }, 405);
}
