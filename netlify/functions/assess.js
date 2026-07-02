// Netlify Function: assess.js
// Scores a student's open-ended response against a MAIL competence rubric using the
// Anthropic Claude API. The API key is read from the ANTHROPIC_API_KEY environment
// variable configured in the Netlify site settings — it is never present in this file
// or in any file shipped to the browser.

const MODEL = "claude-sonnet-5";
const API_URL = "https://api.anthropic.com/v1/messages";

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: "ANTHROPIC_API_KEY environment variable is not set on this Netlify site. " +
               "Add it under Site configuration -> Environment variables, then redeploy."
      })
    };
  }

  let data;
  try {
    data = JSON.parse(event.body || "{}");
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: "Invalid JSON body" }) };
  }

  const { itemTitle, competence, scenario, rubric, responses } = data;

  if (!rubric || !Array.isArray(rubric) || rubric.length === 0 || !responses) {
    return { statusCode: 400, body: JSON.stringify({ error: "Missing rubric or responses" }) };
  }

  const rubricText = rubric.map(r => `- ${r.level}: ${r.text}`).join("\n");
  const responsesText = Object.entries(responses)
    .map(([k, v]) => `${k}: ${(v === undefined || v === null || v === "") ? "(бос / жауап берілмеген)" : v}`)
    .join("\n");

  const prompt = `Сен PISA 2029 MAIL (Медиа және Жасанды Интеллект Сауаттылығы) бағалауының мұғалім-бағалаушысысың.
Төмендегі оқушы жауабын берілген бағалау критерийіне (рубрикаға) сәйкес мұқият бағала.

ТАПСЫРМА: ${itemTitle || "(атауы жоқ)"}
БАҒАЛАНАТЫН ҚҰЗЫРЕТТІЛІК: ${competence || "(көрсетілмеген)"}
СЦЕНАРИЙ: ${scenario || "(сипатталмаған)"}

БАҒАЛАУ КРИТЕРИЙІ (үш деңгей):
${rubricText}

ОҚУШЫНЫҢ ЖАУАПТАРЫ:
${responsesText}

Нұсқаулық:
1. Оқушының жауаптарын жоғарыдағы үш деңгейдің (Low / Intermediate / High) қайсысына сәйкес келетінін мұқият талда.
2. Жауап толық болмаса немесе негізгі бөліктері жетіспесе, бұл "Low" дәрежесіне түсуі мүмкін екенін ескер.
3. МАҢЫЗДЫ — жауапты мұқият тексер: егер жауап (a) кездейсоқ таңбалардан, бір әріп/сөздің қайталануынан
   немесе мағынасыз мәтіннен тұрса (мысалы "asdasd", "................", "лол лол лол"), (b) тапсырмаға
   мүлдем қатысы жоқ, басқа тақырыпта немесе анық спам болса, немесе (c) сұрақтың/рубриканың мәтінін
   немесе тапсырма шартын жай көшіріп қойған болса — бұл жағдайлардың бәрінде МІНДЕТТІ ТҮРДЕ "Low" дәрежесін
   қой және reasons ішінде осыны нақты айт (мысалы: "Жауап тапсырмаға қатысы жоқ немесе мағынасыз көрінеді,
   сондықтан бағаланбады."). Бос немесе жоқ жауаптарды да "Low" деп бағала.
4. Тек нақты жауапта бар дәлелдерге сүйен, оқушының атынан болжам жасама. Оқушыға пайдасын тигізу үшін
   жомарттық танытпа — егер дәлел жеткіліксіз болса, төмен деңгей қой.
5. Жауабыңды ТЕК төмендегі JSON форматында, басқа мәтінсіз қайтар:

{"level": "Low" немесе "Intermediate" немесе "High", "reasons": ["қазақ тілінде қысқа себеп 1", "қысқа себеп 2", "қысқа себеп 3"]}

"reasons" өрісінде 2-4 қысқа, нақты, қазақ тіліндегі сөйлем болсын, әр сөйлем оқушының нақты жауабына сілтеме жасасын. Жауап мағынасыз/қатысы жоқ болса, "reasons" ішінде дәл осы себепті бірінші орынға қой.`;

  try {
    const apiRes = await fetch(API_URL, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 700,
        messages: [{ role: "user", content: prompt }]
      })
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      return {
        statusCode: 502,
        body: JSON.stringify({ error: "Claude API error (" + apiRes.status + "): " + errText.slice(0, 300) })
      };
    }

    const apiJson = await apiRes.json();
    const textBlock = (apiJson.content || []).map(c => c.text || "").join("\n");

    const match = textBlock.match(/\{[\s\S]*\}/);
    if (!match) {
      return { statusCode: 502, body: JSON.stringify({ error: "Claude жауабынан JSON табылмады", raw: textBlock.slice(0, 300) }) };
    }

    let parsed;
    try {
      parsed = JSON.parse(match[0]);
    } catch (e) {
      return { statusCode: 502, body: JSON.stringify({ error: "JSON өңдеу қатесі", raw: match[0].slice(0, 300) }) };
    }

    if (!["Low", "Intermediate", "High"].includes(parsed.level)) {
      parsed.level = "Low";
    }
    if (!Array.isArray(parsed.reasons)) {
      parsed.reasons = ["Автоматты түсіндірме қайтарылмады."];
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ level: parsed.level, reasons: parsed.reasons })
    };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: "Функция қатесі: " + e.message }) };
  }
};
