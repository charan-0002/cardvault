import type { ConfidenceLevel, FieldKey, ParsedFields } from '../types/contact.ts';
import { cleanSingleOcrLine } from './tesseractService.ts';

/**
 * Rule-based business card field parser (zero paid APIs, 100% browser-local).
 *
 * Principle:
 *   - Regex extracts predictable fields locally (email, website, social, PIN, phone, address).
 *   - Keywords detect industry, designation, and company suffixes.
 *   - Person name is scored conservatively (NEVER blindly picks the first unclassified line,
 *     and NEVER treats industry phrases like "REAL ESTATE" as a person's name).
 *   - Remaining short lines (`llmCandidateLines`) are kept clean and privacy-safe
 *     so an optional LLM can classify ONLY name/company/designation/industry.
 */

export const STRONG_COMPANY_SUFFIXES = [
  'pvt ltd',
  'pvt. ltd',
  'pvt.ltd',
  'private limited',
  'public limited',
  'limited',
  'llp',
  'llc',
  'inc',
  'inc.',
  'corp',
  'corp.',
  'corporation',
  'technologies',
  'solutions',
  'industries',
  'enterprises',
  'systems',
  'services',
  'labs',
  'hospital',
  'clinic',
  'diagnostics',
  'university',
  'college',
  'institute',
  'school',
  'academy',
  'foundation',
  'trust',
  'motors',
  'logistics',
  'co.',
  '& co',
];

export const COMPANY_KEYWORDS = [
  ...STRONG_COMPANY_SUFFIXES,
  'ltd',
  'technology',
  'infotech',
  'industry',
  'enterprise',
  'consultancy',
  'consulting',
  'associates',
  'laboratory',
  'laboratories',
  'software',
  'softwares',
  'digital',
  'networks',
  'electronics',
  'engineering',
  'builders',
  'developers',
  'construction',
  'constructions',
  'pharma',
  'pharmaceuticals',
  'healthcare',
  'bank',
  'finance',
  'financial',
  'insurance',
  'capital',
  'ventures',
  'group',
  'holdings',
  'international',
  'global',
  'exports',
  'imports',
  'traders',
  'trading',
  'agency',
  'studios',
  'studio',
  'designs',
  'automobiles',
  'foods',
  'textiles',
  'jewellers',
  'properties',
  'realty',
];

export const INDUSTRY_KEYWORDS = [
  'real estate',
  'realtors',
  'property management',
  'interior design',
  'architecture',
  'construction',
  'information technology',
  'it services',
  'software development',
  'cybersecurity',
  'cloud computing',
  'artificial intelligence',
  'digital marketing',
  'advertising',
  'media & entertainment',
  'public relations',
  'healthcare',
  'medical',
  'dental care',
  'pharmaceuticals',
  'biotechnology',
  'financial services',
  'wealth management',
  'investment banking',
  'accounting',
  'chartered accountants',
  'insurance',
  'banking',
  'legal services',
  'law firm',
  'education',
  'edtech',
  'training',
  'logistics',
  'supply chain',
  'freight',
  'transportation',
  'manufacturing',
  'automation',
  'renewable energy',
  'solar energy',
  'oil & gas',
  'telecommunications',
  'telecom',
  'hospitality',
  'tourism',
  'travel & tours',
  'food & beverage',
  'catering',
  'agriculture',
  'agritech',
  'textiles',
  'fashion',
  'retail',
  'e-commerce',
  'ecommerce',
  'automotive',
  'aviation',
  'human resources',
  'recruitment',
  'staffing',
  'event management',
  'consulting',
];

export const DESIGNATION_KEYWORDS = [
  'chief executive officer',
  'chief technology officer',
  'chief operating officer',
  'chief financial officer',
  'chief marketing officer',
  'ceo',
  'cto',
  'cfo',
  'coo',
  'cmo',
  'co-founder',
  'cofounder',
  'founder',
  'managing director',
  'executive director',
  'director',
  'vice president',
  'assistant vice president',
  'president',
  'general manager',
  'project manager',
  'product manager',
  'marketing manager',
  'sales manager',
  'branch manager',
  'hr manager',
  'operations manager',
  'regional manager',
  'account manager',
  'manager',
  'senior software engineer',
  'software engineer',
  'full stack developer',
  'frontend developer',
  'backend developer',
  'web developer',
  'mobile developer',
  'software developer',
  'solution architect',
  'solutions architect',
  'architect',
  'tech lead',
  'team lead',
  'project lead',
  'engineer',
  'developer',
  'programmer',
  'analyst',
  'data scientist',
  'associate professor',
  'assistant professor',
  'professor',
  'lecturer',
  'principal',
  'hod',
  'head of department',
  'head of',
  'dean',
  'consultant',
  'advisor',
  'realtor',
  'broker',
  'agent',
  'sales executive',
  'marketing executive',
  'business development executive',
  'business development',
  'executive',
  'officer',
  'coordinator',
  'specialist',
  'designer',
  'strategist',
  'researcher',
  'scientist',
  'advocate',
  'lawyer',
  'chartered accountant',
  'accountant',
  'auditor',
  'partner',
  'proprietor',
  'owner',
  'chairman',
  'chairperson',
  'secretary',
  'treasurer',
  'representative',
  'administrator',
  'supervisor',
  'intern',
  'trainee',
  'doctor',
  'physician',
  'surgeon',
  'dentist',
  'pharmacist',
];

const ADDRESS_KEYWORDS = [
  'road',
  'rd',
  'street',
  'st',
  'st.',
  'lane',
  'ln',
  'blvd',
  'boulevard',
  'drive',
  'any city',
  'city',
  'nagar',
  'layout',
  'colony',
  'sector',
  'block',
  'phase',
  'stage',
  'cross',
  'main',
  'floor',
  'flr',
  'plot',
  'no.',
  'no ',
  'flat',
  'suite',
  'building',
  'bldg',
  'tower',
  'plaza',
  'complex',
  'park',
  'arcade',
  'enclave',
  'avenue',
  'ave',
  'marg',
  'highway',
  'nh-',
  'industrial area',
  'industrial estate',
  'tech park',
  'it park',
  'sez',
  'midc',
  'opp',
  'near',
  'behind',
  'beside',
  'dist',
  'taluk',
  'po box',
  'p.o.',
  'extension',
  'extn',
];

const INDIAN_STATES_AND_CITIES = [
  'andhra pradesh',
  'arunachal pradesh',
  'assam',
  'bihar',
  'chhattisgarh',
  'goa',
  'gujarat',
  'haryana',
  'himachal pradesh',
  'jharkhand',
  'karnataka',
  'kerala',
  'madhya pradesh',
  'maharashtra',
  'manipur',
  'meghalaya',
  'mizoram',
  'nagaland',
  'odisha',
  'orissa',
  'punjab',
  'rajasthan',
  'sikkim',
  'tamil nadu',
  'tamilnadu',
  'telangana',
  'tripura',
  'uttar pradesh',
  'uttarakhand',
  'west bengal',
  'delhi',
  'new delhi',
  'bengaluru',
  'bangalore',
  'whitefield',
  'koramangala',
  'indiranagar',
  'electronic city',
  'mumbai',
  'navi mumbai',
  'thane',
  'pune',
  'hyderabad',
  'secunderabad',
  'chennai',
  'coimbatore',
  'madurai',
  'kolkata',
  'ahmedabad',
  'surat',
  'vadodara',
  'jaipur',
  'lucknow',
  'kanpur',
  'nagpur',
  'indore',
  'bhopal',
  'visakhapatnam',
  'vizag',
  'vijayawada',
  'kochi',
  'cochin',
  'thiruvananthapuram',
  'trivandrum',
  'mysuru',
  'mysore',
  'mangaluru',
  'mangalore',
  'noida',
  'gurgaon',
  'gurugram',
  'faridabad',
  'chandigarh',
  'patna',
  'bhubaneswar',
  'guwahati',
  'india',
];

// Business/tagline nouns that should NEVER be mistaken for a person's name
const NON_NAME_WORDS = new Set([
  'real',
  'estate',
  'realty',
  'property',
  'properties',
  'creative',
  'studio',
  'design',
  'designs',
  'marketing',
  'digital',
  'solutions',
  'services',
  'technologies',
  'systems',
  'global',
  'enterprise',
  'enterprises',
  'industries',
  'holdings',
  'group',
  'agency',
  'media',
  'health',
  'care',
  'clinic',
  'hospital',
  'finance',
  'capital',
  'consulting',
  'logistics',
  'motors',
  'foods',
  'textiles',
  'quality',
  'trusted',
  'innovation',
  'excellence',
  'builders',
  'construction',
  'interiors',
  'insurance',
  'investments',
]);

const NAME_TITLE_PREFIXES = /^(dr|mr|mrs|ms|miss|prof|er|adv|ca|shri|smt)\.?\s+/i;

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

const SOCIAL_REGEX =
  /\b(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|instagram\.com|facebook\.com|fb\.com|twitter\.com|x\.com|youtube\.com|github\.com)\/[^\s,;)]+/gi;

const WEBSITE_REGEX =
  /\b(?:https?:\/\/)?(?:www\.)?[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.(?:com|in|co\.in|org\.in|net\.in|ac\.in|gov\.in|org|net|io|ai|co|tech|app|dev|biz|info|me|edu|gov|uk|us|de|sg|ae)(?:\/[^\s,;]*)?\b/gi;

const PIN_CODE_REGEX = /(?:\b(?:pin|pincode|pin\s*code|postal)\s*[:-]?\s*)?\b([1-9]\d{2})\s?(\d{3})\b/gi;

// Matches Indian & international phone numbers, including +123-456-7890, +91 98765 43210, 080-23456789
const PHONE_CANDIDATE_REGEX =
  /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,5}\)[\s.-]?|\d{2,5}[\s.-])?\d{3,5}[\s.-]?\d{3,6}/g;

const MOBILE_LABEL_REGEX = /\b(m|mob|mobile|cell|c|ph|phone|whatsapp|wa|hp)\b\s*[:.-]?/i;
const OFFICE_LABEL_REGEX = /\b(o|off|office|t|tel|telephone|landline|fax|desk|board|ext|work)\b\s*[:.-]?/i;

const TAGLINE_WORDS =
  /\b(www|http|mailto|gst|gstin|cin|pan|iso|certified|since|estd|regd|scan me|follow us|connect|branch|head office|registered office)\b/i;

function normalizeLine(line: string): string {
  return cleanSingleOcrLine(line);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsKeyword(text: string, keywords: string[]): boolean {
  const lower = text.toLowerCase();
  return keywords.some((kw) => {
    const escaped = escapeRegExp(kw);
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    return re.test(lower);
  });
}

function toDisplayCaseIfAllCaps(text: string): string {
  const letters = text.replace(/[^a-zA-Z]/g, '');
  if (!letters) return text;
  const isAllUpper = letters === letters.toUpperCase() && letters.length >= 4;
  if (!isAllUpper) return text;

  return text
    .toLowerCase()
    .split(/\s+/)
    .map((word) => {
      if (/^[a-z]\.?$/.test(word)) return word.toUpperCase();
      if (/^([a-z]\.){2,}$/.test(word)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

function normalizeExtractedPhone(raw: string): string {
  const trimmed = raw.trim().replace(/[()]/g, '').replace(/\s+/g, '');
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');

  if (hasPlus) {
    return `+${digits}`;
  }
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits[2])) {
    return `+${digits}`;
  }
  return raw.trim().replace(/\s+/g, '-').replace(/-+/g, '-');
}

function isLikelyIndianMobile(normalized: string): boolean {
  const digits = normalized.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) return true;
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits[2])) return true;
  return false;
}

function isLikelyLandline(raw: string, normalized: string): boolean {
  const digits = normalized.replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length >= 10 && digits.length <= 12) return true;
  if (/^0\d{2,4}[\s-]/.test(raw.trim())) return true;
  if (digits.length === 12 && digits.startsWith('91') && !/^[6-9]/.test(digits[2])) return true;
  return false;
}

function extractEmails(lines: string[]): { email: string; cleanedLines: string[] } {
  const found: string[] = [];
  const cleanedLines = lines.map((line) => {
    const matches = line.match(EMAIL_REGEX);
    if (!matches) return line;
    for (const m of matches) {
      const lower = m.toLowerCase().replace(/[.,;:]+$/, '');
      if (!found.includes(lower)) found.push(lower);
    }
    return line
      .replace(EMAIL_REGEX, ' ')
      .replace(/\b(?:e-?mail|mail)\s*[:.-]?/gi, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  });
  return { email: found[0] ?? '', cleanedLines };
}

function extractSocialLinks(lines: string[]): { socialLinks: string; cleanedLines: string[] } {
  const found: string[] = [];
  const cleanedLines = lines.map((line) => {
    const matches = line.match(SOCIAL_REGEX);
    if (!matches) return line;
    let updated = line;
    for (const m of matches) {
      const cleaned = m.replace(/[.,;:)]+$/, '');
      if (!found.some((s) => s.toLowerCase() === cleaned.toLowerCase())) {
        found.push(cleaned);
      }
      updated = updated.replace(m, ' ');
    }
    return updated.replace(/\s{2,}/g, ' ').trim();
  });
  return { socialLinks: found.join(', '), cleanedLines };
}

function extractWebsites(lines: string[]): { website: string; cleanedLines: string[] } {
  const found: string[] = [];

  const cleanedLines = lines.map((line) => {
    const matches = line.match(WEBSITE_REGEX);
    if (!matches) return line;
    let updated = line;
    for (const m of matches) {
      const cleaned = m.replace(/[.,;:)]+$/, '');
      if (!found.some((w) => w.toLowerCase() === cleaned.toLowerCase())) {
        found.push(cleaned);
      }
      updated = updated.replace(m, ' ');
    }
    return updated
      .replace(/\b(?:web|website|site|url)\s*[:.-]?/gi, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  });

  return { website: found[0] ?? '', cleanedLines };
}

function extractPinCode(lines: string[]): {
  pinCode: string;
  pinLineIndices: Set<number>;
  cleanedLines: string[];
} {
  let pinCode = '';
  const pinLineIndices = new Set<number>();

  const cleanedLines = lines.map((line, idx) => {
    const lower = line.toLowerCase();
    const looksLikePhoneLine = MOBILE_LABEL_REGEX.test(line) || OFFICE_LABEL_REGEX.test(line);
    const hasPinContext =
      lower.includes('pin') ||
      lower.includes('postal') ||
      containsKeyword(line, INDIAN_STATES_AND_CITIES) ||
      containsKeyword(line, ADDRESS_KEYWORDS) ||
      /[-,]\s*[1-9]\d{2}\s?\d{3}\b/.test(line) ||
      /^[1-9]\d{2}\s?\d{3}$/.test(line.trim());

    if (looksLikePhoneLine && !lower.includes('pin')) return line;

    const regex = new RegExp(PIN_CODE_REGEX.source, 'gi');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(line)) !== null) {
      const candidate = `${match[1]}${match[2]}`;
      const before = line.slice(Math.max(0, match.index - 2), match.index);
      const after = line.slice(match.index + match[0].length, match.index + match[0].length + 2);
      const adjacentDigit = /\d/.test(before.slice(-1)) || /\d/.test(after[0] ?? '');
      if (adjacentDigit) continue;
      if (!hasPinContext) continue;

      if (!pinCode) pinCode = candidate;
      pinLineIndices.add(idx);
      return line
        .replace(match[0], ' ')
        .replace(/\b(?:pin|pincode|pin\s*code|postal)\s*[:-]?/gi, ' ')
        .replace(/[,\s-]+$/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
    }

    return line;
  });

  return { pinCode, pinLineIndices, cleanedLines };
}

interface ExtractedPhone {
  raw: string;
  normalized: string;
  kind: 'mobile' | 'office' | 'unknown';
}

function extractPhones(
  lines: string[],
  extractedPin: string,
): { mobile: string; officePhone: string; cleanedLines: string[]; warnings: string[] } {
  const phones: ExtractedPhone[] = [];
  const warnings: string[] = [];

  const cleanedLines = lines.map((line) => {
    if (/\b(gst|gstin|cin|pan|tan|reg\.?\s*no)\b/i.test(line)) return line;

    const matches = line.match(PHONE_CANDIDATE_REGEX);
    if (!matches) return line;

    const lineHasMobileLabel = MOBILE_LABEL_REGEX.test(line);
    const lineHasOfficeLabel = OFFICE_LABEL_REGEX.test(line);
    let updated = line;

    for (const raw of matches) {
      const digits = raw.replace(/\D/g, '');
      // Strictly reject 6-digit PIN codes and anything shorter than 7 digits
      if (digits.length < 7 || digits.length > 15) continue;
      if (extractedPin && digits === extractedPin) continue;

      if (
        digits.length < 10 &&
        !lineHasMobileLabel &&
        !lineHasOfficeLabel &&
        !/^0\d{2,4}/.test(raw.trim())
      ) {
        continue;
      }

      const normalized = normalizeExtractedPhone(raw);
      const compareKey = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
      if (
        phones.some((p) => {
          const pd = p.normalized.replace(/\D/g, '');
          const pk = pd.length === 12 && pd.startsWith('91') ? pd.slice(2) : pd;
          return pk === compareKey;
        })
      ) {
        updated = updated.replace(raw, ' ');
        continue;
      }

      let kind: ExtractedPhone['kind'] = 'unknown';
      if (lineHasOfficeLabel && !lineHasMobileLabel) kind = 'office';
      else if (lineHasMobileLabel && !lineHasOfficeLabel) kind = 'mobile';
      else if (isLikelyLandline(raw, normalized)) kind = 'office';
      else if (isLikelyIndianMobile(normalized)) kind = 'mobile';

      phones.push({ raw, normalized, kind });
      updated = updated.replace(raw, ' ');
    }

    if (matches.length > 0 && updated !== line) {
      updated = updated
        .replace(MOBILE_LABEL_REGEX, ' ')
        .replace(OFFICE_LABEL_REGEX, ' ')
        .replace(/[/,;:]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
      return updated;
    }
    return line;
  });

  let mobile = '';
  let officePhone = '';

  for (const p of phones) {
    if (p.kind === 'mobile' && !mobile) mobile = p.normalized;
    else if (p.kind === 'office' && !officePhone) officePhone = p.normalized;
  }

  for (const p of phones) {
    if (p.normalized === mobile || p.normalized === officePhone) continue;
    if (!mobile) mobile = p.normalized;
    else if (!officePhone) officePhone = p.normalized;
  }

  if (phones.length > 2) {
    warnings.push(
      `Found ${phones.length} phone numbers on this card; saved the first mobile and office numbers.`,
    );
  }

  return { mobile, officePhone, cleanedLines, warnings };
}

function isLikelyAddressLine(line: string, isPinLine: boolean): boolean {
  if (NAME_TITLE_PREFIXES.test(line) && !isPinLine) return false;
  if (isPinLine && line.length > 0) return true;
  if (containsKeyword(line, ADDRESS_KEYWORDS)) return true;
  // Street number followed by words (e.g., "123 Anywhere St., Any City")
  if (/^\d{1,5}[A-Za-z]?\s+[A-Za-z]/.test(line) && !/\b(iso|gst|cin)\b/i.test(line)) {
    return true;
  }
  if (containsKeyword(line, INDIAN_STATES_AND_CITIES) && !containsKeyword(line, COMPANY_KEYWORDS)) {
    return true;
  }
  return false;
}

function isLikelyIndustryLine(line: string): boolean {
  if (containsKeyword(line, INDUSTRY_KEYWORDS)) return true;
  return false;
}

function isLikelyNameLine(line: string): boolean {
  if (!line) return false;
  if (TAGLINE_WORDS.test(line)) return false;
  if (/\d/.test(line)) return false;
  if (line.includes(',')) return false; // e.g., "LARANA, INC"
  if (containsKeyword(line, COMPANY_KEYWORDS)) return false;
  if (containsKeyword(line, DESIGNATION_KEYWORDS)) return false;
  if (containsKeyword(line, INDUSTRY_KEYWORDS)) return false;
  if (containsKeyword(line, ADDRESS_KEYWORDS)) return false;
  if (containsKeyword(line, INDIAN_STATES_AND_CITIES)) return false;

  const stripped = line.replace(NAME_TITLE_PREFIXES, '').trim();
  const words = stripped.split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > 4) return false;
  if (stripped.length < 3 || stripped.length > 40) return false;

  // Reject if every word (or any word) is a generic business/industry noun like "REAL ESTATE"
  const lowerWords = words.map((w) => w.toLowerCase().replace(/[^a-z]/g, ''));
  const nonNameHits = lowerWords.filter((w) => NON_NAME_WORDS.has(w)).length;
  if (nonNameHits > 0) return false;

  const letterRatio = stripped.replace(/[^a-zA-Z]/g, '').length / stripped.length;
  if (letterRatio < 0.7) return false;

  return words.every(
    (w) =>
      /^[A-Z][a-zA-Z.'-]*$/.test(w) ||
      /^[A-Z]{2,}$/.test(w) ||
      /^[a-zA-Z]\.$/.test(w),
  );
}

/**
 * Main entry point: parses OCR text into structured CardVault fields locally.
 * Never fabricates missing information and cleanly isolates `llmCandidateLines`
 * (ONLY name/company/designation/industry candidates — zero private contact details).
 */
export function parseBusinessCardText(rawText: string): ParsedFields {
  const originalLines = rawText
    .split(/\r?\n/)
    .map(normalizeLine)
    .filter((l) => l.length > 0);

  const warnings: string[] = [];

  // Step 1: High-precision deterministic local extraction
  const emailRes = extractEmails(originalLines);
  const socialRes = extractSocialLinks(emailRes.cleanedLines);
  // Any domain still remaining after email & social removal is a standalone website!
  const webRes = extractWebsites(socialRes.cleanedLines);
  const pinRes = extractPinCode(webRes.cleanedLines);
  const phoneRes = extractPhones(pinRes.cleanedLines, pinRes.pinCode);
  warnings.push(...phoneRes.warnings);

  // Step 2: Classify remaining non-contact lines
  const addressParts: string[] = [];
  const llmCandidateLines: string[] = [];
  const unmatchedLines: string[] = [];

  let designation = '';
  let company = '';
  let industry = '';
  let name = '';

  let nameConfidence: ConfidenceLevel = 'empty';
  let companyConfidence: ConfidenceLevel = 'empty';
  let designationConfidence: ConfidenceLevel = 'empty';
  let industryConfidence: ConfidenceLevel = 'empty';

  const nameCandidates: Array<{ line: string; originalIndex: number; score: number }> = [];

  phoneRes.cleanedLines.forEach((line, idx) => {
    const trimmed = line.replace(/^[,;:\-–—/\\.\s]+|[,;:\-–—/\\.\s]+$/g, '').trim();
    if (!trimmed || trimmed.length < 2) return;

    // Skip tax/registration metadata
    if (/\b(gst|gstin|cin|pan|tan|fssai|iso\s*9001)\b/i.test(trimmed)) {
      unmatchedLines.push(trimmed);
      return;
    }

    const isPinLine = pinRes.pinLineIndices.has(idx);
    const hasStrongCompany = containsKeyword(trimmed, STRONG_COMPANY_SUFFIXES);
    const hasCompanyKw = containsKeyword(trimmed, COMPANY_KEYWORDS);
    const hasDesignationKw = containsKeyword(trimmed, DESIGNATION_KEYWORDS);
    const hasIndustryKw = isLikelyIndustryLine(trimmed);
    const looksAddress = isLikelyAddressLine(trimmed, isPinLine);

    if (looksAddress && !hasStrongCompany && !hasDesignationKw) {
      addressParts.push(trimmed);
      return;
    }

    // Any line that is NOT contact/address/tax info is a clean candidate for the optional LLM
    llmCandidateLines.push(trimmed);

    if (hasStrongCompany && !company && !isPinLine) {
      company = trimmed;
      companyConfidence = 'high';
      return;
    }

    if (hasDesignationKw && !designation && trimmed.split(/\s+/).length <= 7) {
      designation = trimmed;
      designationConfidence = 'high';
      return;
    }

    if (hasIndustryKw && !industry && !hasStrongCompany && trimmed.split(/\s+/).length <= 4) {
      industry = trimmed;
      industryConfidence = 'high';
      return;
    }

    if (hasCompanyKw && !company && !isPinLine) {
      company = trimmed;
      companyConfidence = 'high';
      return;
    }

    if (isLikelyNameLine(trimmed)) {
      let score = 0;
      const wordCount = trimmed.replace(NAME_TITLE_PREFIXES, '').trim().split(/\s+/).length;
      if (wordCount === 2 || wordCount === 3) score += 4;
      else if (wordCount === 1) score += 1;

      if (NAME_TITLE_PREFIXES.test(trimmed)) score += 3;
      // Bonus when positioned near top/middle (and not penalized just because company came first!)
      if (idx <= 3) score += 2;
      // Mixed case proper names like "Juliana Silva" or "Rahul Sharma" strongly signal person names
      if (/^[A-Z][a-z]+(\s+[A-Z][a-z]+)+$/.test(trimmed.replace(NAME_TITLE_PREFIXES, '').trim())) {
        score += 3;
      }
      // Bonus if line right below looks like a designation (classic card layout!)
      const nextLine = phoneRes.cleanedLines[idx + 1] ?? '';
      if (nextLine && containsKeyword(nextLine, DESIGNATION_KEYWORDS)) {
        score += 3;
      }

      nameCandidates.push({ line: trimmed, originalIndex: idx, score });
      return;
    }

    unmatchedLines.push(trimmed);
  });

  // Conservatively select the best person name (DO NOT blindly take the first unclassified line!)
  if (nameCandidates.length > 0) {
    nameCandidates.sort((a, b) => b.score - a.score || a.originalIndex - b.originalIndex);
    const best = nameCandidates[0];
    if (best.score >= 4) {
      name = toDisplayCaseIfAllCaps(best.line);
      nameConfidence = best.score >= 6 ? 'high' : 'medium';
    } else {
      // Weak guess: keep unmatched and warn rather than confidently mislabeling
      unmatchedLines.push(best.line);
    }

    for (let i = 1; i < nameCandidates.length; i++) {
      const leftover = nameCandidates[i].line;
      if (!company && nameCandidates[i].originalIndex <= 3 && !NAME_TITLE_PREFIXES.test(leftover)) {
        company = leftover;
        companyConfidence = 'low';
        warnings.push(
          'Company name was guessed without a company keyword (e.g., Pvt Ltd, Inc). Please verify.',
        );
      } else {
        unmatchedLines.push(leftover);
      }
    }
  }

  if (!name && originalLines.length > 0) {
    warnings.push(
      'Could not confidently identify a person name. Enter manually or try optional AI classification.',
    );
  }

  const address = addressParts
    .map((p) => p.replace(/[,;\s]+$/g, '').trim())
    .filter(Boolean)
    .join(', ');

  const fields = {
    name,
    designation,
    company,
    industry,
    mobile: phoneRes.mobile,
    officePhone: phoneRes.officePhone,
    email: emailRes.email,
    website: webRes.website,
    socialLinks: socialRes.socialLinks,
    address,
    pinCode: pinRes.pinCode,
  };

  const confidence: Record<FieldKey, ConfidenceLevel> = {
    name: fields.name ? nameConfidence : 'empty',
    designation: fields.designation ? designationConfidence : 'empty',
    company: fields.company ? companyConfidence : 'empty',
    industry: fields.industry ? industryConfidence : 'empty',
    mobile: fields.mobile
      ? fields.mobile.replace(/\D/g, '').length >= 10
        ? 'high'
        : 'medium'
      : 'empty',
    officePhone: fields.officePhone ? 'medium' : 'empty',
    email: fields.email ? 'high' : 'empty',
    website: fields.website ? 'high' : 'empty',
    socialLinks: fields.socialLinks ? 'high' : 'empty',
    address: fields.address ? (pinRes.pinCode ? 'high' : 'medium') : 'empty',
    pinCode: fields.pinCode ? 'high' : 'empty',
  };

  return {
    fields,
    confidence,
    warnings,
    unmatchedLines,
    llmCandidateLines,
  };
}
