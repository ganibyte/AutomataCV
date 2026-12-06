/**
 * AutomataCV — Resume Information Extractors & CFG Parser
 *
 * Uses ONLY AutomataEngine from engine.js (zero RegExp literals).
 */
(function (globalScope) {
  'use strict';

  var Engine =
    typeof AutomataEngine !== 'undefined'
      ? AutomataEngine
      : typeof require === 'function'
      ? require('./engine.js')
      : null;

  if (!Engine) {
    throw new Error('AutomataEngine (engine.js) must be loaded before extractors.js');
  }

  // ---------------------------------------------------------------------------
  // Utility helpers (no RegExp)
  // ---------------------------------------------------------------------------

  function nowMs() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function isAlpha(code) {
    return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
  }

  function isDigit(code) {
    return code >= 48 && code <= 57;
  }

  function isWordChar(ch) {
    if (!ch) return false;
    var code = ch.charCodeAt(0);
    return isAlpha(code) || isDigit(code) || code === 95; // _
  }

  function escapeForRegex(str) {
    var special = '\\.*+?()[]|';
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (special.indexOf(ch) !== -1) {
        out += '\\' + ch;
      } else {
        out += ch;
      }
    }
    return out;
  }

  function toCaseInsensitiveRegex(str) {
    var special = '\\.*+?()[]|';
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      var code = ch.charCodeAt(0);
      if (isAlpha(code)) {
        out += '[' + ch.toLowerCase() + ch.toUpperCase() + ']';
      } else if (special.indexOf(ch) !== -1) {
        out += '\\' + ch;
      } else {
        out += ch;
      }
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // 1. Field Regex Definitions (compiled by AutomataEngine)
  // ---------------------------------------------------------------------------

  var MONTHS_PATTERN =
    '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|' +
    'January|February|March|April|June|July|August|September|October|November|December)';

  var FIELD_PATTERNS = {
    email: '[a-zA-Z0-9._%+\\-]+@[a-zA-Z0-9.\\-]+\\.[a-zA-Z][a-zA-Z]+',
    linkedin: '(https?://)?(www\\.)?linkedin\\.com/in/[a-zA-Z0-9\\-_%]+/?',
    github: '(https?://)?(www\\.)?github\\.com/[a-zA-Z0-9\\-_]+(/[a-zA-Z0-9\\-_.]+)?/?',
    website: 'https?://[a-zA-Z0-9.\\-]+\\.[a-zA-Z][a-zA-Z]+(/[a-zA-Z0-9.\\-_/?=&%#~+]*)?',
    phone:
      '(\\+91[\\- ]?\\d\\d\\d\\d\\d[\\- ]?\\d\\d\\d\\d\\d|' +
      '\\+\\d\\d?[\\- ]?\\(?\\d\\d\\d?\\)?[\\- ]?\\d\\d\\d\\d?[\\- ]?\\d\\d\\d\\d|' +
      '\\(\\d\\d\\d\\)[\\- ]?\\d\\d\\d[\\- ]?\\d\\d\\d\\d)',
    dates:
      '(((' + MONTHS_PATTERN + ' \\d\\d\\d\\d)|\\d\\d\\d\\d) ?[\\-\u2013] ?((' +
      MONTHS_PATTERN + ' \\d\\d\\d\\d)|\\d\\d\\d\\d|Present|Current))',
    cgpa:
      '((CGPA|GPA)[: ]*\\d(\\.\\d\\d?)?(/[14]\\d?(\\.0)?)?|' +
      '\\d\\.\\d\\d?/[14]\\d?(\\.0)?|' +
      '\\d\\d(\\.\\d\\d?)?%)'
  };

  // ---------------------------------------------------------------------------
  // 2. Skills Dictionary (150+ skills across 8 categories)
  // ---------------------------------------------------------------------------

  var SKILLS_BY_CATEGORY = {
    Languages: [
      'Python', 'Java', 'JavaScript', 'TypeScript', 'C', 'C++', 'C#', 'Go',
      'Rust', 'Kotlin', 'Swift', 'Ruby', 'PHP', 'Scala', 'R', 'SQL',
      'Bash', 'Dart', 'MATLAB', 'Perl', 'Haskell', 'Lua'
    ],
    Web: [
      'HTML', 'CSS', 'React', 'Angular', 'Vue', 'Next.js', 'Node.js', 'Express',
      'Django', 'Flask', 'FastAPI', 'Spring Boot', 'Tailwind CSS', 'Bootstrap',
      'GraphQL', 'REST API', 'Redux', 'Webpack', 'Vite', 'Sass', 'jQuery', 'ASP.NET'
    ],
    'Data/AI': [
      'Machine Learning', 'Deep Learning', 'NLP', 'Computer Vision', 'TensorFlow',
      'PyTorch', 'Scikit-learn', 'Pandas', 'NumPy', 'Matplotlib', 'Keras', 'OpenCV',
      'LangChain', 'Hugging Face', 'XGBoost', 'Spark', 'Tableau', 'Power BI',
      'Data Analysis', 'Statistics', 'Reinforcement Learning', 'LLM'
    ],
    'Cloud/DevOps': [
      'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Terraform', 'Jenkins',
      'GitHub Actions', 'CI/CD', 'Linux', 'Nginx', 'Apache', 'Ansible',
      'Prometheus', 'Grafana', 'Serverless', 'Lambda', 'EC2', 'S3', 'CloudFormation'
    ],
    Databases: [
      'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'SQLite', 'Oracle', 'SQL Server',
      'Cassandra', 'DynamoDB', 'Firebase', 'Elasticsearch', 'Neo4j', 'Snowflake',
      'BigQuery', 'Supabase'
    ],
    Tools: [
      'Git', 'GitHub', 'GitLab', 'VS Code', 'Jira', 'Postman', 'Figma',
      'Docker Compose', 'Maven', 'Gradle', 'npm', 'Yarn', 'Notion', 'Slack',
      'IntelliJ', 'PyCharm', 'Swagger', 'Jupyter'
    ],
    'CS Core': [
      'Data Structures', 'Algorithms', 'Operating Systems', 'DBMS',
      'Computer Networks', 'OOP', 'System Design', 'Theory of Computation',
      'Compiler Design', 'Distributed Systems', 'Cryptography', 'Software Engineering',
      'Automata Theory', 'Microservices', 'Unit Testing'
    ],
    'Soft Skills': [
      'Leadership', 'Communication', 'Teamwork', 'Problem Solving', 'Time Management',
      'Agile', 'Scrum', 'Critical Thinking', 'Presentation', 'Mentoring',
      'Collaboration', 'Adaptability', 'Project Management', 'Analytical Thinking',
      'Public Speaking', 'Conflict Resolution'
    ]
  };

  // Map lowercase skill -> { canonical, category }
  var SKILL_LOOKUP = {};
  var ALL_SKILL_PATTERNS = [];

  (function initSkillIndex() {
    var categories = Object.keys(SKILLS_BY_CATEGORY);
    for (var c = 0; c < categories.length; c++) {
      var cat = categories[c];
      var list = SKILLS_BY_CATEGORY[cat];
      for (var i = 0; i < list.length; i++) {
        var skill = list[i];
        var key = skill.toLowerCase();
        SKILL_LOOKUP[key] = { canonical: skill, category: cat };
        ALL_SKILL_PATTERNS.push(escapeForRegex(key));
      }
    }
  })();

  // ---------------------------------------------------------------------------
  // 3. Section-Header Dictionary & DFA
  // ---------------------------------------------------------------------------

  var SECTION_HEADERS = [
    'summary', 'professional summary', 'objective', 'career objective', 'profile', 'about',
    'education', 'academic background', 'academics',
    'experience', 'work experience', 'professional experience', 'employment', 'internships',
    'projects', 'academic projects', 'personal projects', 'key projects',
    'skills', 'technical skills', 'core competencies', 'technologies',
    'certifications', 'certificates', 'licenses',
    'achievements', 'awards', 'honors', 'accomplishments',
    'publications', 'research', 'extracurricular', 'activities',
    'interests', 'hobbies', 'languages', 'coursework', 'relevant coursework'
  ];

  // ---------------------------------------------------------------------------
  // Compile All Automata Once (lazily or at module load)
  // ---------------------------------------------------------------------------

  var compiledCache = null;

  function getCompiledAutomata() {
    if (compiledCache) return compiledCache;

    var t0 = nowMs();
    var fieldAutomata = {};
    var fieldKeys = Object.keys(FIELD_PATTERNS);
    for (var i = 0; i < fieldKeys.length; i++) {
      var k = fieldKeys[i];
      fieldAutomata[k] = Engine.compileRegex(FIELD_PATTERNS[k]);
    }

    // Build single case-insensitive skills DFA (compiled on lowercase alphabet;
    // scanned against text.toLowerCase() so compilation stays fast and exact)
    var skillsPattern = ALL_SKILL_PATTERNS.join('|');
    var skillsCompiled = Engine.compileRegex(skillsPattern);

    // Build case-insensitive section header DFA
    var headerAlts = [];
    for (var h = 0; h < SECTION_HEADERS.length; h++) {
      headerAlts.push(toCaseInsensitiveRegex(SECTION_HEADERS[h]));
    }
    var sectionHeaderCompiled = Engine.compileRegex('(' + headerAlts.join('|') + '):?');

    var compileMs = Number((nowMs() - t0).toFixed(2));

    compiledCache = {
      fields: fieldAutomata,
      skills: skillsCompiled,
      sectionHeader: sectionHeaderCompiled,
      compileMs: compileMs
    };
    return compiledCache;
  }

  // ---------------------------------------------------------------------------
  // 4. Name Detection (first meaningful line made of letters only)
  // ---------------------------------------------------------------------------

  function isLettersAndSpacesOnly(line) {
    if (!line || line.length < 2) return false;
    var hasLetter = false;
    for (var i = 0; i < line.length; i++) {
      var code = line.charCodeAt(i);
      if (isAlpha(code)) {
        hasLetter = true;
      } else if (code !== 32) {
        return false;
      }
    }
    return hasLetter;
  }

  function detectName(text, sectionHeaderDfa) {
    if (!text) return null;
    var lines = text.split('\n');
    for (var i = 0; i < lines.length; i++) {
      var trimmed = lines[i].trim();
      if (!trimmed) continue;
      if (isLettersAndSpacesOnly(trimmed)) {
        if (Engine.fullMatch(sectionHeaderDfa, trimmed)) {
          continue;
        }
        return trimmed;
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // 5. CFG & Recursive-Descent Parser
  //    Grammar:
  //      Resume  -> Header Section+
  //      Section -> Title Entry+
  //      Entry   -> Line+
  // ---------------------------------------------------------------------------

  function tokenizeLinesForCFG(text, sectionHeaderDfa) {
    var rawLines = text.split('\n');
    var tokens = [];
    for (var i = 0; i < rawLines.length; i++) {
      var trimmed = rawLines[i].trim();
      if (trimmed.length === 0) {
        tokens.push({ type: 'BLANK', lineNumber: i + 1, text: '' });
      } else if (Engine.fullMatch(sectionHeaderDfa, trimmed)) {
        var cleanTitle = trimmed.endsWith(':')
          ? trimmed.slice(0, trimmed.length - 1).trim()
          : trimmed;
        tokens.push({ type: 'SECTION_TITLE', lineNumber: i + 1, text: cleanTitle });
      } else {
        tokens.push({ type: 'LINE', lineNumber: i + 1, text: trimmed });
      }
    }
    return tokens;
  }

  function parseResumeCFG(text, sectionHeaderDfa) {
    var tokens = tokenizeLinesForCFG(text, sectionHeaderDfa);
    var pos = 0;
    var errors = [];

    function peek() {
      return pos < tokens.length ? tokens[pos] : null;
    }

    function skipBlanks() {
      while (peek() && peek().type === 'BLANK') {
        pos++;
      }
    }

    // Header -> LINE* (lines before the first SECTION_TITLE)
    function parseHeader() {
      var lines = [];
      while (peek() && peek().type !== 'SECTION_TITLE') {
        var tok = peek();
        if (tok.type === 'LINE') {
          lines.push({ type: 'Line', lineNumber: tok.lineNumber, text: tok.text });
        }
        pos++;
      }
      return { type: 'Header', lines: lines };
    }

    // Entry -> Line+
    function parseEntry() {
      skipBlanks();
      var children = [];
      while (peek() && peek().type === 'LINE') {
        var tok = peek();
        children.push({ type: 'Line', lineNumber: tok.lineNumber, text: tok.text });
        pos++;
      }
      if (children.length === 0) {
        return null;
      }
      return { type: 'Entry', children: children };
    }

    // Section -> Title Entry+
    function parseSection() {
      var titleTok = peek();
      if (!titleTok || titleTok.type !== 'SECTION_TITLE') {
        errors.push('Expected SECTION_TITLE at token index ' + pos);
        return null;
      }
      pos++; // consume SECTION_TITLE

      var entries = [];
      skipBlanks();
      while (peek() && peek().type !== 'SECTION_TITLE') {
        var entry = parseEntry();
        if (entry) {
          entries.push(entry);
        }
        skipBlanks();
      }

      if (entries.length === 0) {
        errors.push('Section "' + titleTok.text + '" has no entries (expected Entry+)');
      }

      return {
        type: 'Section',
        title: titleTok.text,
        lineNumber: titleTok.lineNumber,
        children: entries
      };
    }

    // Resume -> Header Section+
    skipBlanks();
    var header = parseHeader();
    var sections = [];

    while (peek()) {
      if (peek().type === 'SECTION_TITLE') {
        var sec = parseSection();
        if (sec) sections.push(sec);
      } else {
        pos++;
      }
    }

    if (sections.length === 0) {
      errors.push('Resume must contain at least one Section (Section+)');
    }

    return {
      type: 'Resume',
      valid: errors.length === 0,
      errors: errors,
      children: [header].concat(sections)
    };
  }

  // ---------------------------------------------------------------------------
  // Word-Boundary Check & Overlap Prevention
  // ---------------------------------------------------------------------------

  function isSkillWordBoundary(text, start, end, skillLower) {
    var prev = start > 0 ? text[start - 1] : '';
    var next = end < text.length ? text[end] : '';

    if (isWordChar(prev)) return false;

    // For skills ending with '+' or '#' (e.g. c++, c#), next just cannot be a word char
    var lastSkillChar = skillLower[skillLower.length - 1];
    if (lastSkillChar === '+' || lastSkillChar === '#') {
      if (isWordChar(next)) return false;
      return true;
    }

    // For 'c', avoid matching 'c' inside 'c++' or 'c#'
    if (skillLower === 'c' && (next === '+' || next === '#')) {
      return false;
    }

    if (isWordChar(next)) return false;
    return true;
  }

  function overlapsAny(occupied, start, end) {
    for (var i = 0; i < occupied.length; i++) {
      var r = occupied[i];
      if (start < r.end && end > r.start) {
        return true;
      }
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // 7. Resume Score & Improvement Tips
  // ---------------------------------------------------------------------------

  function computeScore(result) {
    var total = 0;
    var breakdown = [];
    var tips = [];

    // 1. Name (10)
    if (result.name) {
      total += 10;
      breakdown.push({ label: 'Name detected', points: 10, max: 10 });
    } else {
      breakdown.push({ label: 'Name detected', points: 0, max: 10 });
      tips.push('Add your full name on the first line using letters only.');
    }

    // 2. Email (15)
    if (result.fields.email.length > 0) {
      total += 15;
      breakdown.push({ label: 'Email', points: 15, max: 15 });
    } else {
      breakdown.push({ label: 'Email', points: 0, max: 15 });
      tips.push('Missing email address — add a professional contact email.');
    }

    // 3. Phone (10)
    if (result.fields.phone.length > 0) {
      total += 10;
      breakdown.push({ label: 'Phone', points: 10, max: 10 });
    } else {
      breakdown.push({ label: 'Phone', points: 0, max: 10 });
      tips.push('Missing phone number — include a reachable contact number.');
    }

    // 4. Online Profiles: LinkedIn (5) + GitHub (5)
    var profilePts = 0;
    if (result.fields.linkedin.length > 0) profilePts += 5;
    else tips.push('Add your LinkedIn profile URL.');
    if (result.fields.github.length > 0) profilePts += 5;
    else tips.push('Add your GitHub profile URL to showcase code.');
    total += profilePts;
    breakdown.push({ label: 'LinkedIn & GitHub', points: profilePts, max: 10 });

    // 5. Education & Academics (10)
    var hasEducationSec = false;
    var hasProjectsSec = false;
    var hasExperienceSec = false;
    for (var i = 0; i < result.sections.length; i++) {
      var t = result.sections[i].title.toLowerCase();
      if (t.indexOf('education') !== -1 || t.indexOf('academic') !== -1) hasEducationSec = true;
      if (t.indexOf('project') !== -1) hasProjectsSec = true;
      if (t.indexOf('experience') !== -1 || t.indexOf('internship') !== -1 || t.indexOf('employment') !== -1) {
        hasExperienceSec = true;
      }
    }

    var eduPts = 0;
    if (hasEducationSec) eduPts += 5;
    else tips.push('Add an Education section.');
    if (result.fields.cgpa.length > 0 || result.fields.dates.length > 0) eduPts += 5;
    else tips.push('Include graduation dates or CGPA/Percentage.');
    total += eduPts;
    breakdown.push({ label: 'Education & Dates/CGPA', points: eduPts, max: 10 });

    // 6. Projects / Experience (15)
    var expProjPts = 0;
    if (hasProjectsSec) expProjPts += 8;
    else tips.push('No Projects section found — add key academic or personal projects.');
    if (hasExperienceSec) expProjPts += 7;
    else tips.push('Add an Experience or Internships section if applicable.');
    total += expProjPts;
    breakdown.push({ label: 'Experience & Projects', points: expProjPts, max: 15 });

    // 7. Skills (20)
    var skillCount = result.skills.total;
    var skillPts = 0;
    if (skillCount >= 10) {
      skillPts = 20;
    } else if (skillCount >= 5) {
      skillPts = 12;
      tips.push('Fewer than 10 skills detected (' + skillCount + ') — list more relevant technical skills.');
    } else if (skillCount >= 1) {
      skillPts = 6;
      tips.push('Fewer than 10 skills detected (' + skillCount + ') — add a dedicated Skills section.');
    } else {
      tips.push('No technical skills detected — add a Skills section with relevant tools and languages.');
    }
    total += skillPts;
    breakdown.push({ label: 'Skills (' + skillCount + ')', points: skillPts, max: 20 });

    // 8. Structure / CFG Parse Validity (10)
    var structPts = 0;
    if (result.sections.length >= 3 && result.parseTree && result.parseTree.valid) {
      structPts = 10;
    } else if (result.sections.length >= 1) {
      structPts = 5;
      tips.push('Organize your resume into at least 3 clear sections (e.g. Education, Projects, Skills).');
    } else {
      tips.push('Use clear section headers such as Education, Experience, Projects, and Skills.');
    }
    total += structPts;
    breakdown.push({ label: 'Document Structure', points: structPts, max: 10 });

    return {
      total: total,
      max: 100,
      breakdown: breakdown,
      tips: tips
    };
  }

  // ---------------------------------------------------------------------------
  // 6. extract(text)
  // ---------------------------------------------------------------------------

  function extract(text) {
    if (typeof text !== 'string') {
      throw new TypeError('Resume text must be a string');
    }

    var automata = getCompiledAutomata();
    var tStart = nowMs();

    var occupied = [];
    var allMatches = [];

    // Helper to record non-overlapping matches
    function collectField(fieldName, dfa) {
      var found = Engine.scan(dfa, text);
      var values = [];
      for (var i = 0; i < found.length; i++) {
        var m = found[i];
        if (overlapsAny(occupied, m.start, m.end)) continue;
        occupied.push({ start: m.start, end: m.end });
        values.push(m.match);
        allMatches.push({
          type: fieldName,
          value: m.match,
          start: m.start,
          end: m.end
        });
      }
      return values;
    }

    // Fields in priority order so LinkedIn/GitHub aren't stolen by Website
    var tFields0 = nowMs();
    var fields = {
      email: collectField('email', automata.fields.email.minDfa),
      linkedin: collectField('linkedin', automata.fields.linkedin.minDfa),
      github: collectField('github', automata.fields.github.minDfa),
      website: collectField('website', automata.fields.website.minDfa),
      phone: collectField('phone', automata.fields.phone.minDfa),
      dates: collectField('dates', automata.fields.dates.minDfa),
      cgpa: collectField('cgpa', automata.fields.cgpa.minDfa)
    };
    var fieldsMs = Number((nowMs() - tFields0).toFixed(2));

    // Skills (case-insensitive DFA + word-boundary check + no overlap)
    var tSkills0 = nowMs();
    var lowerText = text.toLowerCase();
    var rawSkillMatches = Engine.scan(automata.skills.minDfa, lowerText);

    var byCategory = {};
    var categoryNames = Object.keys(SKILLS_BY_CATEGORY);
    for (var c = 0; c < categoryNames.length; c++) {
      byCategory[categoryNames[c]] = [];
    }
    var seenSkills = new Set();
    var skillList = [];

    for (var s = 0; s < rawSkillMatches.length; s++) {
      var sm = rawSkillMatches[s];
      if (!isSkillWordBoundary(lowerText, sm.start, sm.end, sm.match)) continue;
      if (overlapsAny(occupied, sm.start, sm.end)) continue;

      var info = SKILL_LOOKUP[sm.match];
      if (!info) continue;

      occupied.push({ start: sm.start, end: sm.end });
      allMatches.push({
        type: 'skill',
        category: info.category,
        value: text.slice(sm.start, sm.end),
        canonical: info.canonical,
        start: sm.start,
        end: sm.end
      });

      if (!seenSkills.has(info.canonical)) {
        seenSkills.add(info.canonical);
        skillList.push(info.canonical);
        byCategory[info.category].push(info.canonical);
      }
    }
    var skillsMs = Number((nowMs() - tSkills0).toFixed(2));

    // Sort allMatches by position
    allMatches.sort(function (a, b) { return a.start - b.start; });

    // Name & CFG Parse Tree
    var tParse0 = nowMs();
    var sectionHeaderDfa = automata.sectionHeader.minDfa;
    var name = detectName(text, sectionHeaderDfa);
    var parseTree = parseResumeCFG(text, sectionHeaderDfa);

    var sections = [];
    for (var n = 0; n < parseTree.children.length; n++) {
      var node = parseTree.children[n];
      if (node.type === 'Section') {
        var secLines = [];
        for (var e = 0; e < node.children.length; e++) {
          var entry = node.children[e];
          for (var l = 0; l < entry.children.length; l++) {
            secLines.push(entry.children[l].text);
          }
        }
        sections.push({
          title: node.title,
          lineNumber: node.lineNumber,
          lines: secLines
        });
      }
    }
    var parseMs = Number((nowMs() - tParse0).toFixed(2));

    var extractMs = Number((nowMs() - tStart).toFixed(2));

    var result = {
      name: name,
      fields: fields,
      skills: {
        total: skillList.length,
        list: skillList,
        byCategory: byCategory
      },
      sections: sections,
      parseTree: parseTree,
      matches: allMatches,
      timing: {
        compileMs: automata.compileMs,
        fieldsMs: fieldsMs,
        skillsMs: skillsMs,
        parseMs: parseMs,
        extractMs: extractMs,
        totalMs: Number((automata.compileMs + extractMs).toFixed(2))
      }
    };

    result.score = computeScore(result);
    return result;
  }

  // ---------------------------------------------------------------------------
  // 8. SAMPLE Student Resume
  // ---------------------------------------------------------------------------

  var SAMPLE = [
    'Aarav Sharma',
    'aarav.sharma@iitd.ac.in | +91 98765 43210',
    'linkedin.com/in/aarav-sharma | github.com/aaravsharma | https://aaravsharma.dev',
    '',
    'Summary',
    'Final-year B.Tech Computer Science student passionate about Distributed Systems, Machine Learning, and Compiler Design.',
    '',
    'Education',
    'Indian Institute of Technology Delhi — B.Tech in Computer Science & Engineering',
    '2022 - 2026 | CGPA: 8.94/10',
    '',
    'Delhi Public School, R.K. Puram — Senior Secondary (Class XII)',
    '2020 - 2022 | 96.4%',
    '',
    'Experience',
    'Software Engineering Intern — CloudScale Labs',
    'Jun 2025 - Present',
    'Built REST API microservices in Go and Python with PostgreSQL and Redis caching.',
    'Automated CI/CD pipelines using Docker, Kubernetes, and GitHub Actions on AWS.',
    '',
    'Projects',
    'AutomataCV — Regex Engine & Resume Parser',
    'Jan 2025 - Apr 2025',
    'Implemented Thompson NFA, Subset Construction, and Moore DFA Minimization in JavaScript.',
    '',
    'NeuralSearch — Semantic Document Retriever',
    'Aug 2024 - Dec 2024',
    'Trained NLP embeddings with PyTorch, Hugging Face, and FastAPI; deployed via Docker.',
    '',
    'Skills',
    'Languages: Python, Java, JavaScript, TypeScript, C++, Go, SQL',
    'Web & Databases: React, Node.js, FastAPI, PostgreSQL, MongoDB, Redis',
    'Data & Cloud: PyTorch, Pandas, NumPy, AWS, Docker, Kubernetes, Git, Linux',
    'CS Core & Soft Skills: Data Structures, Algorithms, Theory of Computation, Operating Systems, Leadership, Teamwork',
    '',
    'Certifications',
    'AWS Certified Cloud Practitioner (2024)',
    '',
    'Achievements',
    'ICPC Asia West Regionalist 2024; Winner at Smart India Hackathon 2023.'
  ].join('\n');

  // ---------------------------------------------------------------------------
  // Export for Browser & Node.js
  // ---------------------------------------------------------------------------

  var AutomataExtractors = {
    FIELD_PATTERNS: FIELD_PATTERNS,
    SKILLS_BY_CATEGORY: SKILLS_BY_CATEGORY,
    SECTION_HEADERS: SECTION_HEADERS,
    SAMPLE: SAMPLE,
    getCompiledAutomata: getCompiledAutomata,
    detectName: detectName,
    parseResumeCFG: parseResumeCFG,
    extract: extract
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AutomataExtractors;
    if (typeof require !== 'undefined' && require.main === module) {
      console.log(JSON.stringify(extract(SAMPLE), null, 2));
    }
  }
  if (typeof globalScope !== 'undefined') {
    globalScope.AutomataExtractors = AutomataExtractors;
    globalScope.extract = extract;
    globalScope.SAMPLE = SAMPLE;
  }
})(typeof window !== 'undefined' ? window : globalThis);
