const SHEET_NAME = "Sheet1";
const STATS_SHEET_NAME = "統計總覽";
const STUDENTS_SHEET_NAME = "學生名單";
const DRIVE_FOLDER_NAME = "劍擊學習紀錄_JSON";
const DEFAULT_STUDENTS = ["Hailey", "Hayden"];

const GEMINI_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
];

const HEADERS = [
  "id",
  "date",
  "student",
  "session_type",
  "summary",
  "why_to_learn",
  "skills_detected",
  "key_takeaways",
  "coach_feedback",
  "next_focus",
  "opponent_name",
  "score",
  "what_worked",
  "why_lost_category",
  "why_lost_detail",
  "next_bout_strategy",
  "ai_reflection_prompt",
  "raw_transcript",
  "json_drive_url",
  "raw_json",
  "student_reflections",
  "youtube_url",
  "coach_comments",
];

const SYSTEM_INSTRUCTION = `
你是一位專業、細心且擅長引導學生思考的香港劍擊助教。
你的任務是聆聽小朋友課後用廣東話（可能夾雜少量英文劍擊術語）錄製的 Voice Memo，或閱讀家長／學生輸入的課堂筆記文字，將其轉化為結構化的 JSON 學習紀錄。

【語言規範（非常重要）】
1. raw_transcript：如為語音輸入，忠實記錄並整理語音全文（修正錯別字及劍擊英文術語，保留原本的廣東話表達以供查閱）；如為文字輸入，整理保留原本輸入文字。
2. 其餘所有欄位（summary、why_to_learn、key_takeaways、student_reflections、coach_feedback、next_focus、sparring_details、ai_reflection_prompt）：必須全部使用標準繁體中文書面語（不可夾雜「唔、喺、嘅、啲、佢、㗎、咁」等粵語口語字），可適當保留常見英文劍擊術語（如 Disengage、Parry-Riposte、Flèche）。

【分類規則】
1. 判斷課堂類型 (session_type)：
   - "group"：團體課（通常提及集體步法、基本功練習）
   - "private"：個人課（通常提及一對一教練調整動作、微調細節）
   - "sparring"：實戰堂（通常提及與隊友對打、比數、勝負；若內容同時包含練習與實戰對打，且有明確對戰或比數時，優先歸類為 "sparring"）

2. 技術分類 (skills_detected)：
   - category 請優先歸類到以下 6 個主幹之一：
     「步法與距離」、「直接進攻」、「複合進攻與假動作」、「防守與還擊」、「進階戰術」、「規則與實戰思維」。
     僅當訓練內容明顯不屬於以上 6 類時，才建立簡短清晰的中文新分類名稱。
   - skill_name：精簡具體的技術名稱（中文為主，可附英文術語如「繞劍 (Disengage)」）。若提示中有附上學生過往已學技術清單，遇到相同技術時請沿用完全一致的名稱以便系統合併統計；確屬清單以外的新招式，請標記 is_new_skill 為 true。

【內容抽取與反思要求】
- key_takeaways：列出本堂核心技術與戰術學習重點（精簡條列）。
- student_reflections：專注分析並摘錄小朋友親口表達或文字中提及的自我反思（如察覺急躁、不敢進攻、失分反省或改進想法）。如完全沒有自我反思，請輸出空陣列 []。
- why_to_learn：用小朋友易於理解、具體的書面語一句話，說明學習此技術的目的或適用時機。
- sparring_details：如為實戰堂，客觀拆解對手是誰、哪一招有效 (what_worked)、失分原因屬於「技術問題」、「距離時機」或「戰術判斷」哪一類 (why_lost.category)，詳細說明原因，並提出下次對戰策略。如非實戰堂，字串設為 null、陣列設為 []。
- ai_reflection_prompt：不需要過度哄勸，直接給出一條客觀、具體且具啟發性的課後思考問題或下次上課小實驗。
`.trim();

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    session_type: { type: "STRING", enum: ["group", "private", "sparring"] },
    raw_transcript: { type: "STRING" },
    summary: { type: "STRING" },
    why_to_learn: { type: "STRING" },
    skills_detected: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          category: { type: "STRING" },
          skill_name: { type: "STRING" },
          is_new_skill: { type: "BOOLEAN" },
        },
        required: ["category", "skill_name", "is_new_skill"],
      },
    },
    key_takeaways: { type: "ARRAY", items: { type: "STRING" } },
    student_reflections: { type: "ARRAY", items: { type: "STRING" } },
    coach_feedback: { type: "ARRAY", items: { type: "STRING" } },
    next_focus: { type: "STRING" },
    sparring_details: {
      type: "OBJECT",
      properties: {
        opponent_name: { type: "STRING", nullable: true },
        score: { type: "STRING", nullable: true },
        what_worked: { type: "ARRAY", items: { type: "STRING" } },
        why_lost: {
          type: "OBJECT",
          properties: {
            category: {
              type: "STRING",
              enum: ["技術問題", "距離時機", "戰術判斷"],
              nullable: true,
            },
            detail: { type: "STRING", nullable: true },
          },
          required: ["category", "detail"],
        },
        next_bout_strategy: { type: "STRING", nullable: true },
      },
      required: [
        "opponent_name",
        "score",
        "what_worked",
        "why_lost",
        "next_bout_strategy",
      ],
    },
    ai_reflection_prompt: { type: "STRING" },
  },
  required: [
    "session_type",
    "raw_transcript",
    "summary",
    "why_to_learn",
    "skills_detected",
    "key_takeaways",
    "student_reflections",
    "coach_feedback",
    "next_focus",
    "sparring_details",
    "ai_reflection_prompt",
  ],
};

function signCoachShare_(student, idsStr) {
  const secret =
    PropertiesService.getScriptProperties().getProperty("APP_API_SECRET") ||
    "FENCING_COACH_DEFAULT_SALT";
  const raw = `${secret}|COACH|${String(student || "")}|${String(idsStr || "")}`;
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw);
  return bytes
    .map((b) => (b < 0 ? b + 256 : b).toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 20);
}

function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    if (p.mode === "coach") {
      const student = String(p.student || "");
      const idsStr = String(p.ids || "");
      const sig = String(p.sig || "");
      if (!idsStr || sig !== signCoachShare_(student, idsStr)) {
        return jsonResponse({ ok: false, error: "教練分享連結無效或已過期" });
      }
      const allowedIds = idsStr.split(",").map((s) => s.trim()).filter(Boolean);
      const matched = getAllRecordsRaw()
        .filter((r) => allowedIds.indexOf(r.id) !== -1 && (!student || r.student === student))
        .map((r) => {
          const copy = Object.assign({}, r);
          delete copy._driveUrl;
          return copy;
        });
      return jsonResponse({
        ok: true,
        isCoachMode: true,
        coachStudent: student,
        records: matched,
        students: student ? [student] : [],
      });
    }

    const data = getInitialData(p.student || "", p.code || "");
    return jsonResponse(Object.assign({ ok: true, isCoachMode: false }, data));
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    const props = PropertiesService.getScriptProperties();
    const expectedSecret = props.getProperty("APP_API_SECRET");
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const action = body.action || "analyze";

    // 教練模式留言（憑簽章 sig 驗證，無需主密碼，且僅能留言不可刪改其他欄位）
    if (action === "coachComment") {
      const student = String(body.student || "");
      const idsStr = String(body.ids || "");
      const sig = String(body.sig || "");
      const targetId = String(body.id || "");
      const isParent = Boolean(expectedSecret && body.secret === expectedSecret);
      const allowedIds = idsStr.split(",").map((s) => s.trim()).filter(Boolean);
      const isValidCoachSig =
        Boolean(idsStr && targetId && sig === signCoachShare_(student, idsStr) && allowedIds.indexOf(targetId) !== -1);

      if (!isParent && !isValidCoachSig) {
        return jsonResponse({ ok: false, error: "教練驗證失敗，無法提交評語" });
      }
      if (!String(body.comment || "").trim()) {
        throw new Error("請輸入教練評語內容");
      }

      const updated = addCoachCommentById_(targetId, body.author || "教練", body.comment);
      if (isValidCoachSig && !isParent) {
        const matched = getAllRecordsRaw()
          .filter((r) => allowedIds.indexOf(r.id) !== -1 && (!student || r.student === student))
          .map((r) => {
            const copy = Object.assign({}, r);
            delete copy._driveUrl;
            return copy;
          });
        return jsonResponse({ ok: true, record: updated, records: matched });
      }
      return jsonResponse({
        ok: true,
        record: updated,
        records: getFilteredRecords(body.viewStudent || "", body.accessCode || body.secret || ""),
      });
    }

    // 其餘管理動作一律驗證主密碼
    if (expectedSecret && body.secret !== expectedSecret) {
      return jsonResponse({ ok: false, error: "Unauthorized" });
    }

    if (action === "verifySecret") {
      return jsonResponse({ ok: true });
    }

    // 產生防竄改教練分享簽章
    if (action === "createCoachLink") {
      const student = String(body.student || "");
      const idsArr = Array.isArray(body.ids) ? body.ids : String(body.ids || "").split(",");
      const idsStr = idsArr.map((s) => String(s).trim()).filter(Boolean).join(",");
      if (!idsStr) throw new Error("請至少選擇一堂筆記");
      const sig = signCoachShare_(student, idsStr);
      return jsonResponse({ ok: true, student, ids: idsStr, sig });
    }

    const viewStudent = body.viewStudent || "";
    const accessCode = body.accessCode || body.secret || "";

    if (action === "delete") {
      if (!body.id) throw new Error("缺少紀錄 ID");
      deleteRecordById(body.id);
      return jsonResponse({
        ok: true,
        deletedId: body.id,
        records: getFilteredRecords(viewStudent, accessCode),
        students: getVisibleStudentList(viewStudent, accessCode),
      });
    }

    if (action === "update") {
      if (!body.id || !body.updates) throw new Error("缺少更新資料");
      const updated = updateRecordById(body.id, body.updates);
      return jsonResponse({
        ok: true,
        record: updated,
        records: getFilteredRecords(viewStudent, accessCode),
        students: getVisibleStudentList(viewStudent, accessCode),
      });
    }

    if (action === "createManual") {
      if (!body.record) throw new Error("缺少筆記資料");
      const created = createManualRecordCore(body.record);
      return jsonResponse({
        ok: true,
        record: created.record,
        jsonDriveUrl: created.jsonDriveUrl,
        records: getFilteredRecords(viewStudent, accessCode),
        students: getVisibleStudentList(viewStudent, accessCode),
      });
    }

    if (action === "analyzeText") {
      if (!body.text || !String(body.text).trim()) throw new Error("請輸入筆記文字內容");
      const student = cleanStudentName(body.student);
      ensureStudentRegistered(student);
      const recordDate = extractRecordDate(body.date, "", "");
      const result = analyzeTextAndSaveCore(
        String(body.text).trim(),
        student,
        recordDate,
        body.sessionType || "auto",
        body.youtubeUrl || ""
      );
      return jsonResponse({
        ok: true,
        record: result.record,
        jsonDriveUrl: result.jsonDriveUrl,
        records: getFilteredRecords(viewStudent, accessCode),
        students: getVisibleStudentList(viewStudent, accessCode),
      });
    }

    if (!body.audioBase64) {
      return jsonResponse({ ok: false, error: "缺少 audioBase64" });
    }

    const student = cleanStudentName(body.student);
    ensureStudentRegistered(student);

    const mimeType = normalizeMimeType(body.mimeType, body.fileName || "voice.m4a");
    const recordDate = extractRecordDate(body.date, body.fileName || "", body.fileDate || "");
    const result = analyzeAudioAndSaveCore(
      body.audioBase64,
      mimeType,
      student,
      recordDate,
      body.sessionType || "auto",
      body.youtubeUrl || ""
    );

    const ghUrl = (props.getProperty("GITHUB_PAGES_URL") || "").replace(/\/+$/, "");
    const code = getStudentAccessCode(student);
    const codeParam = code ? `&code=${encodeURIComponent(code)}` : "";
    const fullUrl = ghUrl
      ? `${ghUrl}/?id=${encodeURIComponent(result.record.id)}&student=${encodeURIComponent(student)}${codeParam}`
      : "";

    return jsonResponse({
      ok: true,
      record: result.record,
      jsonDriveUrl: result.jsonDriveUrl,
      fullUrl: fullUrl,
      records: getFilteredRecords(viewStudent, accessCode),
      students: getVisibleStudentList(viewStudent, accessCode),
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function getInitialData(studentFilter, accessCode) {
  const visibleStudents = getVisibleStudentList(studentFilter || "", accessCode || "");
  const records = getFilteredRecords(studentFilter || "", accessCode || "");
  return {
    records: records,
    students: visibleStudents,
    isScopedLock: Boolean(studentFilter && getStudentAccessCode(studentFilter)),
  };
}

function extractRecordDate(explicitDate, fileName, fileDate) {
  const exp = String(explicitDate || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(exp)) return exp;

  const fn = String(fileName || "").trim();
  if (fn) {
    let m = fn.match(/(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])/);
    if (m) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;

    m = fn.match(/(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](20\d{2})/);
    if (m) return `${m[3]}-${pad2(m[2])}-${pad2(m[1])}`;

    m = fn.match(/(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  }

  const fd = String(fileDate || "").trim();
  if (fd) {
    const m = fd.match(/^(20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])/);
    if (m) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
    const parsed = new Date(fd);
    if (!isNaN(parsed.getTime())) {
      return Utilities.formatDate(parsed, "Asia/Hong_Kong", "yyyy-MM-dd");
    }
  }

  return Utilities.formatDate(new Date(), "Asia/Hong_Kong", "yyyy-MM-dd");
}

function pad2(v) {
  return String(v).padStart(2, "0");
}

function getExistingSkillNamesForStudent(student) {
  const all = getAllRecordsRaw();
  const names = [];
  all.forEach((r) => {
    if ((r.student || "未分類") !== student) return;
    (r.skills_detected || []).forEach((s) => {
      if (s && s.skill_name && names.indexOf(s.skill_name) === -1) {
        names.push(s.skill_name);
      }
    });
  });
  return names.slice(0, 60);
}

function callGeminiWithFallback(apiKey, requestBody) {
  let lastError = "";
  for (let i = 0; i < GEMINI_FALLBACK_MODELS.length; i++) {
    const model = GEMINI_FALLBACK_MODELS[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = UrlFetchApp.fetch(endpoint, {
        method: "post",
        contentType: "application/json",
        headers: { "x-goog-api-key": apiKey },
        payload: JSON.stringify(requestBody),
        muteHttpExceptions: true,
      });

      const code = res.getResponseCode();
      if (code < 300) {
        return JSON.parse(res.getContentText());
      }

      lastError = `Gemini API 錯誤 (${code}) [${model}]: ${res.getContentText()}`;
      if (code === 503 || code === 429) {
        Utilities.sleep(1500);
        continue;
      }
      if (code === 404) break;
      throw new Error(lastError);
    }
  }
  throw new Error(lastError || "所有 Gemini 模型均暫時無法使用");
}

function analyzeAudioAndSaveCore(rawBase64, mimeType, student, recordDate, sessionTypeHint, youtubeUrl) {
  const apiKey = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY");
  if (!apiKey) throw new Error("未設定指令碼屬性 GEMINI_API_KEY");

  const cleanBase64 = String(rawBase64)
    .replace(/^data:[^;]+;base64,/, "")
    .replace(/\s+/g, "");

  const existingSkills = getExistingSkillNamesForStudent(student);
  const skillHintText = existingSkills.length
    ? `\n學生過往已使用的技術名稱清單（請優先沿用一致名稱）：${existingSkills.join("、")}`
    : "";
  const typeHintText =
    sessionTypeHint && sessionTypeHint !== "auto"
      ? `\n課堂類型已指定為：${sessionTypeHint}。`
      : "";

  const requestBody = {
    systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `學生姓名：${student}。課堂日期為 ${recordDate}。請仔細聆聽小朋友的劍擊課堂錄音，嚴格按照系統指令與 JSON Schema 輸出學習紀錄。${typeHintText}${skillHintText}`,
          },
          { inlineData: { mimeType: mimeType, data: cleanBase64 } },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  const resJson = callGeminiWithFallback(apiKey, requestBody);
  const textOut = resJson.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!textOut) throw new Error("Gemini 未有回傳內容");

  const parsed = JSON.parse(textOut);
  if (sessionTypeHint && sessionTypeHint !== "auto") {
    parsed.session_type = sessionTypeHint;
  }

  return persistNewRecord(parsed, student, recordDate, youtubeUrl);
}

function analyzeTextAndSaveCore(textInput, student, recordDate, sessionTypeHint, youtubeUrl) {
  const apiKey = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY");
  if (!apiKey) throw new Error("未設定指令碼屬性 GEMINI_API_KEY");

  const existingSkills = getExistingSkillNamesForStudent(student);
  const skillHintText = existingSkills.length
    ? `\n學生過往已使用的技術名稱清單（請優先沿用一致名稱）：${existingSkills.join("、")}`
    : "";
  const typeHintText =
    sessionTypeHint && sessionTypeHint !== "auto"
      ? `\n課堂類型已指定為：${sessionTypeHint}。`
      : "";

  const requestBody = {
    systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `學生姓名：${student}。課堂日期為 ${recordDate}。${typeHintText}${skillHintText}\n\n以下是家長或學生記錄的課堂內容文字，請整理為結構化 JSON 學習紀錄：\n${textInput}`,
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  const resJson = callGeminiWithFallback(apiKey, requestBody);
  const textOut = resJson.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!textOut) throw new Error("Gemini 未有回傳內容");

  const parsed = JSON.parse(textOut);
  if (sessionTypeHint && sessionTypeHint !== "auto") {
    parsed.session_type = sessionTypeHint;
  }
  if (!parsed.raw_transcript) parsed.raw_transcript = textInput;

  return persistNewRecord(parsed, student, recordDate, youtubeUrl);
}

function createManualRecordCore(input) {
  const student = cleanStudentName(input.student);
  ensureStudentRegistered(student);
  const recordDate = extractRecordDate(input.date, "", "");
  const sparring = input.sparring_details || {};

  const parsed = {
    session_type: input.session_type || "group",
    raw_transcript: input.raw_transcript || input.summary || "",
    summary: input.summary || "",
    why_to_learn: input.why_to_learn || "",
    skills_detected: Array.isArray(input.skills_detected) ? input.skills_detected : [],
    key_takeaways: Array.isArray(input.key_takeaways) ? input.key_takeaways : [],
    student_reflections: Array.isArray(input.student_reflections) ? input.student_reflections : [],
    coach_feedback: Array.isArray(input.coach_feedback) ? input.coach_feedback : [],
    next_focus: input.next_focus || "",
    sparring_details: {
      opponent_name: sparring.opponent_name || null,
      score: sparring.score || null,
      what_worked: Array.isArray(sparring.what_worked) ? sparring.what_worked : [],
      why_lost: {
        category: (sparring.why_lost && sparring.why_lost.category) || null,
        detail: (sparring.why_lost && sparring.why_lost.detail) || null,
      },
      next_bout_strategy: sparring.next_bout_strategy || null,
    },
    ai_reflection_prompt: input.ai_reflection_prompt || "",
    coach_comments: [],
  };

  return persistNewRecord(parsed, student, recordDate, input.youtube_url || "");
}

function persistNewRecord(parsed, student, recordDate, youtubeUrl) {
  const recordId = generateNextRecordId(recordDate);
  const record = Object.assign(
    {
      id: recordId,
      date: recordDate,
      student: student,
      youtube_url: String(youtubeUrl || "").trim(),
      coach_comments: [],
    },
    parsed
  );

  const jsonDriveUrl = saveJsonToDrive(record);
  saveToSheet(record, jsonDriveUrl);
  syncStatsSheet(getAllRecordsRaw());
  record._driveUrl = jsonDriveUrl;

  return { record, jsonDriveUrl };
}

function buildSheetRowValues(record, jsonDriveUrl) {
  const skillsText = (record.skills_detected || [])
    .map((s) => `[${s.category}] ${s.skill_name}${s.is_new_skill ? " (新技術)" : ""}`)
    .join("\n");

  const sparring = record.sparring_details || {};
  const whyLost = sparring.why_lost || {};
  const coachCommentsText = (record.coach_comments || [])
    .map((c) => `[${c.date || ""} ${c.author || "教練"}] ${c.text}`)
    .join("\n");

  return [
    record.id,
    record.date,
    record.student || "未分類",
    record.session_type,
    record.summary,
    record.why_to_learn,
    skillsText,
    (record.key_takeaways || []).join("\n"),
    (record.coach_feedback || []).join("\n"),
    record.next_focus,
    sparring.opponent_name || "",
    sparring.score || "",
    (sparring.what_worked || []).join("\n"),
    whyLost.category || "",
    whyLost.detail || "",
    sparring.next_bout_strategy || "",
    record.ai_reflection_prompt,
    record.raw_transcript,
    jsonDriveUrl || "",
    JSON.stringify(record),
    (record.student_reflections || []).join("\n"),
    record.youtube_url || "",
    coachCommentsText,
  ];
}

function findRowIndexById(sheet, recordId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues().flat();
  const idx = ids.findIndex((id) => String(id) === String(recordId));
  return idx === -1 ? -1 : idx + 2;
}

function extractDriveFileId(url) {
  const m = String(url || "").match(/\/d\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : "";
}

function addCoachCommentById_(recordId, author, text) {
  const sheet = getMainSheet();
  const rowNum = findRowIndexById(sheet, recordId);
  if (rowNum === -1) throw new Error("找不到該筆紀錄");

  const rowVals = sheet.getRange(rowNum, 1, 1, HEADERS.length).getValues()[0];
  const driveUrl = rowVals[18] || "";
  const record = JSON.parse(rowVals[19]);
  const nowHK = Utilities.formatDate(new Date(), "Asia/Hong_Kong", "yyyy-MM-dd HH:mm");

  if (!Array.isArray(record.coach_comments)) record.coach_comments = [];
  record.coach_comments.push({
    author: String(author || "教練").trim() || "教練",
    text: String(text || "").trim(),
    date: nowHK,
  });

  let finalDriveUrl = driveUrl;
  const fileId = extractDriveFileId(driveUrl);
  if (fileId) {
    try {
      DriveApp.getFileById(fileId).setContent(JSON.stringify(record, null, 2));
    } catch (e) {}
  }

  const newRow = buildSheetRowValues(record, finalDriveUrl);
  sheet.getRange(rowNum, 1, 1, HEADERS.length).setValues([newRow]);
  record._driveUrl = finalDriveUrl;
  return record;
}

function updateRecordById(recordId, updates) {
  const sheet = getMainSheet();
  const rowNum = findRowIndexById(sheet, recordId);
  if (rowNum === -1) throw new Error("找不到該筆紀錄");

  const rowVals = sheet.getRange(rowNum, 1, 1, HEADERS.length).getValues()[0];
  const driveUrl = rowVals[18] || "";
  const record = JSON.parse(rowVals[19]);

  const editableFields = [
    "date",
    "student",
    "session_type",
    "summary",
    "why_to_learn",
    "skills_detected",
    "key_takeaways",
    "student_reflections",
    "coach_feedback",
    "next_focus",
    "ai_reflection_prompt",
    "raw_transcript",
    "youtube_url",
    "sparring_details",
  ];

  editableFields.forEach((key) => {
    if (updates[key] !== undefined) {
      record[key] = updates[key];
    }
  });

  if (record.student) ensureStudentRegistered(cleanStudentName(record.student));

  let finalDriveUrl = driveUrl;
  const fileId = extractDriveFileId(driveUrl);
  if (fileId) {
    try {
      DriveApp.getFileById(fileId).setContent(JSON.stringify(record, null, 2));
    } catch (e) {}
  } else {
    finalDriveUrl = saveJsonToDrive(record);
  }

  const newRow = buildSheetRowValues(record, finalDriveUrl);
  sheet.getRange(rowNum, 1, 1, HEADERS.length).setValues([newRow]);

  syncStatsSheet(getAllRecordsRaw());
  record._driveUrl = finalDriveUrl;
  return record;
}

function deleteRecordById(recordId) {
  const sheet = getMainSheet();
  const rowNum = findRowIndexById(sheet, recordId);
  if (rowNum === -1) throw new Error("找不到該筆紀錄");

  const driveUrl = sheet.getRange(rowNum, 19).getValue();
  const fileId = extractDriveFileId(driveUrl);
  if (fileId) {
    try {
      DriveApp.getFileById(fileId).setTrashed(true);
    } catch (e) {}
  }

  sheet.deleteRow(rowNum);
  syncStatsSheet(getAllRecordsRaw());
}

function cleanStudentName(name) {
  const s = String(name || "").trim();
  return s || "未分類";
}

function normalizeMimeType(mime, fileName) {
  const m = String(mime || "").toLowerCase().split(";")[0].trim();
  const n = String(fileName || "").toLowerCase();
  if (m === "audio/x-m4a" || m === "audio/m4a" || n.endsWith(".m4a")) return "audio/mp4";
  if (m === "audio/mp3" || n.endsWith(".mp3")) return "audio/mpeg";
  if (n.endsWith(".wav")) return "audio/wav";
  if (n.endsWith(".aac")) return "audio/aac";
  if (n.endsWith(".webm") || m === "audio/webm") return "audio/webm";
  if (n.endsWith(".ogg") || m === "audio/ogg") return "audio/ogg";
  return m || "audio/mp4";
}

function getStudentsSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(STUDENTS_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(STUDENTS_SHEET_NAME);
    sheet.appendRow(["student_name", "access_code (可留空；填寫後該生需憑專屬連結或密碼查看)"]);
  }
  return sheet;
}

function getStudentDirectory() {
  const sheet = getStudentsSheet();
  const lastRow = sheet.getLastRow();
  const map = {};
  if (lastRow >= 2) {
    const rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    rows.forEach((r) => {
      const name = String(r[0] || "").trim();
      const code = String(r[1] || "").trim();
      if (name) map[name] = code;
    });
  }
  return map;
}

function ensureStudentRegistered(student) {
  if (student === "未分類") return;
  const dir = getStudentDirectory();
  if (dir[student] === undefined) {
    getStudentsSheet().appendRow([student, ""]);
  }
}

function getStudentAccessCode(student) {
  const dir = getStudentDirectory();
  return dir[student] || "";
}

function isAdminAuthorized(accessCode) {
  const adminSecret = PropertiesService.getScriptProperties().getProperty("APP_API_SECRET");
  return Boolean(adminSecret && accessCode === adminSecret);
}

function getVisibleStudentList(studentFilter, accessCode) {
  const dir = getStudentDirectory();
  const allFromRecords = getAllRecordsRaw().map((r) => r.student || "未分類");
  const allNames = Array.from(
    new Set([...DEFAULT_STUDENTS, ...Object.keys(dir), ...allFromRecords])
  ).filter(Boolean);

  if (isAdminAuthorized(accessCode)) return allNames;

  return allNames.filter((name) => {
    const requiredCode = dir[name] || "";
    if (!requiredCode) return true;
    return name === studentFilter && accessCode === requiredCode;
  });
}

function getFilteredRecords(studentFilter, accessCode) {
  const records = getAllRecordsRaw();
  const dir = getStudentDirectory();
  const isAdmin = isAdminAuthorized(accessCode);

  if (studentFilter) {
    const requiredCode = dir[studentFilter] || "";
    if (requiredCode && !isAdmin && accessCode !== requiredCode) {
      throw new Error("存取碼不正確，無法查看該學生的紀錄");
    }
    return records.filter((r) => (r.student || "未分類") === studentFilter);
  }

  if (isAdmin) return records;

  return records.filter((r) => {
    const s = r.student || "未分類";
    return !(dir[s] || "");
  });
}

function getMainSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
  } else if (sheet.getLastColumn() < HEADERS.length) {
    for (let c = sheet.getLastColumn(); c < HEADERS.length; c++) {
      sheet.getRange(1, c + 1).setValue(HEADERS[c]);
    }
  }
  return sheet;
}

function generateNextRecordId(dateStr) {
  const compact = String(dateStr).replace(/-/g, "");
  const prefix = `rec_${compact}_`;
  const sheet = getMainSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return `${prefix}001`;

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues().flat();
  let maxNum = 0;
  ids.forEach((id) => {
    const s = String(id);
    if (s.startsWith(prefix)) {
      const n = parseInt(s.slice(prefix.length), 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  });
  return `${prefix}${String(maxNum + 1).padStart(3, "0")}`;
}

function getOrCreateFolder(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function saveJsonToDrive(record) {
  const rootFolders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  const rootFolder = rootFolders.hasNext()
    ? rootFolders.next()
    : DriveApp.createFolder(DRIVE_FOLDER_NAME);

  const studentFolder = getOrCreateFolder(rootFolder, record.student || "未分類");
  const file = studentFolder.createFile(
    `${record.id}.json`,
    JSON.stringify(record, null, 2),
    "application/json"
  );
  return file.getUrl();
}

function saveToSheet(record, jsonDriveUrl) {
  const sheet = getMainSheet();
  sheet.appendRow(buildSheetRowValues(record, jsonDriveUrl));
}

function getAllRecordsRaw() {
  const sheet = getMainSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const rows = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  const records = [];
  for (let i = 0; i < rows.length; i++) {
    const rawJson = rows[i][19];
    const driveUrl = rows[i][18];
    const studentCol = rows[i][2];
    const ytCol = rows[i][21] || "";
    if (!rawJson) continue;
    try {
      const rec = JSON.parse(rawJson);
      if (!rec.student) rec.student = studentCol || "未分類";
      if (!rec.youtube_url && ytCol) rec.youtube_url = ytCol;
      if (!Array.isArray(rec.coach_comments)) rec.coach_comments = [];
      rec._driveUrl = driveUrl || "";
      records.push(rec);
    } catch (e) {}
  }

  records.sort(
    (a, b) =>
      String(b.date || "").localeCompare(String(a.date || "")) ||
      String(b.id || "").localeCompare(String(a.id || ""))
  );
  return records;
}

function computeStats(records) {
  const baseCats = [
    "步法與距離",
    "直接進攻",
    "複合進攻與假動作",
    "防守與還擊",
    "進階戰術",
    "規則與實戰思維",
  ];
  const sessionCounts = { group: 0, private: 0, sparring: 0 };
  const catCount = {};
  const newSkills = {};
  baseCats.forEach((c) => {
    catCount[c] = 0;
    newSkills[c] = [];
  });

  const whyLostStats = { 技術問題: 0, 距離時機: 0, 戰術判斷: 0 };
  let totalSkills = 0;

  records.forEach((r) => {
    if (sessionCounts[r.session_type] !== undefined) sessionCounts[r.session_type] += 1;
    (r.skills_detected || []).forEach((s) => {
      if (!s || !s.category) return;
      totalSkills += 1;
      if (catCount[s.category] === undefined) {
        catCount[s.category] = 0;
        newSkills[s.category] = [];
      }
      catCount[s.category] += 1;
      if (s.is_new_skill && newSkills[s.category].indexOf(s.skill_name) === -1) {
        newSkills[s.category].push(s.skill_name);
      }
    });
    const lostCat = r.sparring_details && r.sparring_details.why_lost && r.sparring_details.why_lost.category;
    if (lostCat && whyLostStats[lostCat] !== undefined) whyLostStats[lostCat] += 1;
  });

  const skillCategoryStats = Object.keys(catCount)
    .map((c) => ({
      category: c,
      count: catCount[c],
      percentage: totalSkills > 0 ? Math.round((catCount[c] / totalSkills) * 100) : 0,
      newSkills: newSkills[c] || [],
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totalSessions: records.length,
    sessionCounts,
    skillCategoryStats,
    whyLostStats,
  };
}

function syncStatsSheet(allRecords) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(STATS_SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(STATS_SHEET_NAME);
  sheet.clear();

  const nowHK = Utilities.formatDate(new Date(), "Asia/Hong_Kong", "yyyy-MM-dd HH:mm");
  const rows = [
    ["🤺 香港劍擊助教｜多學生訓練統計總覽", "", "", `最後更新：${nowHK}`],
    ["", "", "", ""],
  ];

  const byStudent = {};
  allRecords.forEach((r) => {
    const name = r.student || "未分類";
    if (!byStudent[name]) byStudent[name] = [];
    byStudent[name].push(r);
  });

  Object.keys(byStudent).forEach((studentName) => {
    const recs = byStudent[studentName];
    const st = computeStats(recs);
    rows.push([
      `👤 學生：${studentName}（共 ${st.totalSessions} 堂）`,
      `個人課：${st.sessionCounts.private}`,
      `團體課：${st.sessionCounts.group}`,
      `實戰：${st.sessionCounts.sparring}`,
    ]);
    rows.push(["技術分類", "出現次數", "佔比", "已解鎖新技術"]);
    st.skillCategoryStats.forEach((s) => {
      rows.push([s.category, s.count, `${s.percentage}%`, s.newSkills.join("、") || "-"]);
    });
    rows.push([
      "實戰失分主因",
      `戰術判斷：${st.whyLostStats["戰術判斷"]}`,
      `距離時機：${st.whyLostStats["距離時機"]}`,
      `技術問題：${st.whyLostStats["技術問題"]}`,
    ]);
    rows.push(["最近一次重點", recs[0].date, recs[0].next_focus, recs[0].ai_reflection_prompt]);
    rows.push(["", "", "", ""]);
  });

  sheet.getRange(1, 1, rows.length, 4).setValues(rows);
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
