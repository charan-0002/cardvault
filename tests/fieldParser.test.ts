import assert from 'node:assert/strict';
import test from 'node:test';
import { findDuplicates, normalizePhoneForCompare } from '../src/services/duplicateService.ts';
import {
  createBackupPayload,
  generateCSV,
  generateVCard,
  parseBackupJson,
  safeExternalUrl,
  safeMapsHref,
  safeWhatsAppHref,
} from '../src/services/exportService.ts';
import { parseBusinessCardText } from '../src/services/fieldParser.ts';
import { buildLlmPrompt, parseAndValidateLlmResponse } from '../src/services/llmService.ts';
import { cleanOcrText } from '../src/services/tesseractService.ts';
import type { Contact } from '../src/types/contact.ts';
import { SYNTHETIC_CARDS } from './sampleCards.ts';

// 1. Test all 12 synthetic Indian business cards
for (const sample of SYNTHETIC_CARDS) {
  test(`fieldParser: ${sample.id} (${sample.description})`, () => {
    const result = parseBusinessCardText(sample.rawText);
    const { fields } = result;

    if (sample.expected.name !== undefined) {
      assert.equal(fields.name, sample.expected.name);
    }
    if (sample.expected.designationIncludes !== undefined) {
      assert.ok(
        fields.designation.toLowerCase().includes(sample.expected.designationIncludes.toLowerCase()),
        `Expected designation "${fields.designation}" to include "${sample.expected.designationIncludes}"`,
      );
    }
    if (sample.expected.companyIncludes !== undefined) {
      assert.ok(
        fields.company.toLowerCase().includes(sample.expected.companyIncludes.toLowerCase()),
        `Expected company "${fields.company}" to include "${sample.expected.companyIncludes}"`,
      );
    }
    if (sample.expected.industryIncludes !== undefined) {
      assert.ok(
        fields.industry.toLowerCase().includes(sample.expected.industryIncludes.toLowerCase()),
        `Expected industry "${fields.industry}" to include "${sample.expected.industryIncludes}"`,
      );
    }
    if (sample.expected.socialLinksIncludes !== undefined) {
      assert.ok(
        fields.socialLinks.toLowerCase().includes(sample.expected.socialLinksIncludes.toLowerCase()),
        `Expected socialLinks "${fields.socialLinks}" to include "${sample.expected.socialLinksIncludes}"`,
      );
    }
    if (sample.expected.mobile !== undefined) {
      assert.equal(fields.mobile, sample.expected.mobile);
    }
    if (sample.expected.officePhone !== undefined) {
      assert.equal(fields.officePhone, sample.expected.officePhone);
    }
    if (sample.expected.email !== undefined) {
      assert.equal(fields.email, sample.expected.email);
    }
    if (sample.expected.website !== undefined) {
      assert.equal(fields.website, sample.expected.website);
    }
    if (sample.expected.pinCode !== undefined) {
      assert.equal(fields.pinCode, sample.expected.pinCode);
    }
    if (sample.expected.addressIncludes !== undefined) {
      assert.ok(
        fields.address.toLowerCase().includes(sample.expected.addressIncludes.toLowerCase()),
        `Expected address "${fields.address}" to include "${sample.expected.addressIncludes}"`,
      );
    }
  });
}

// 2. PIN code must NEVER leak into phone fields
test('fieldParser: 6-digit PIN code is never classified as a phone number', () => {
  const result = parseBusinessCardText(`Suresh Kumar
ABC Traders
MG Road, Mysuru, Karnataka 570001`);
  assert.equal(result.fields.pinCode, '570001');
  assert.equal(result.fields.mobile, '');
  assert.equal(result.fields.officePhone, '');
});

// 3. Duplicate detection normalization
test('duplicateService: detects matching phone, email, and name+company', () => {
  assert.equal(normalizePhoneForCompare('+91 98765 43210'), '9876543210');
  assert.equal(normalizePhoneForCompare('+91-98765-43210'), '9876543210');
  assert.equal(normalizePhoneForCompare('09876543210'), '9876543210');

  const existing: Contact[] = [
    {
      id: 'c1',
      name: 'Rahul Sharma',
      designation: 'Senior Software Engineer',
      company: 'ABC Technologies Pvt Ltd',
      mobile: '+919876543210',
      officePhone: '',
      email: 'rahul@example.com',
      website: 'www.example.com',
      address: 'Whitefield, Bengaluru',
      pinCode: '560066',
      notes: '',
      eventTag: '',
      createdAt: 1000,
      updatedAt: 1000,
    },
  ];

  const byPhone = findDuplicates(
    { ...existing[0], name: 'R. Sharma', email: '', company: '', mobile: '98765 43210' },
    existing,
  );
  assert.equal(byPhone.length, 1);
  assert.deepEqual(byPhone[0].reasons, ['phone']);

  const byEmail = findDuplicates(
    { ...existing[0], mobile: '', name: 'Different', company: '', email: 'RAHUL@EXAMPLE.COM' },
    existing,
  );
  assert.equal(byEmail.length, 1);
  assert.deepEqual(byEmail[0].reasons, ['email']);

  const byNameCompany = findDuplicates(
    { ...existing[0], mobile: '', email: '', name: 'rahul sharma', company: 'ABC Technologies Pvt. Ltd.' },
    existing,
  );
  assert.equal(byNameCompany.length, 1);
  assert.deepEqual(byNameCompany[0].reasons, ['name-company']);
});

// 4. vCard, CSV, JSON backup/restore & URL validation
test('exportService: generates valid vCard, CSV, JSON backup round-trip, and validates URLs', () => {
  const contact: Contact = {
    id: 'test-1',
    name: 'Rahul Sharma',
    designation: 'Senior Software Engineer',
    company: 'ABC Technologies Pvt Ltd',
    mobile: '+919876543210',
    officePhone: '080-23456789',
    email: 'rahul@example.com',
    website: 'www.example.com',
    address: 'Whitefield, Bengaluru',
    pinCode: '560066',
    notes: 'Met at tech meetup',
    eventTag: 'Tech Meetup',
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  };

  const vcf = generateVCard(contact);
  assert.ok(vcf.includes('BEGIN:VCARD'));
  assert.ok(vcf.includes('VERSION:3.0'));
  assert.ok(vcf.includes('FN:Rahul Sharma'));
  assert.ok(vcf.includes('N:Sharma;Rahul;;;'));
  assert.ok(vcf.includes('TEL;TYPE=CELL:+919876543210'));
  assert.ok(vcf.includes('TEL;TYPE=WORK:08023456789'));
  assert.ok(vcf.includes('EMAIL:rahul@example.com'));
  assert.ok(vcf.includes('END:VCARD'));

  const csv = generateCSV([contact]);
  assert.ok(csv.startsWith('Name,Designation,Company,'));
  assert.ok(csv.includes('"Whitefield, Bengaluru"'));

  const payload = createBackupPayload(
    [contact],
    [{ contactId: 'test-1', frontDataUrl: 'data:image/jpeg;base64,abc', updatedAt: 1 }],
    [],
    true,
  );
  const restored = parseBackupJson(JSON.stringify(payload));
  assert.equal(restored.contacts.length, 1);
  assert.equal(restored.contacts[0].email, 'rahul@example.com');
  assert.equal(restored.images?.length, 1);

  assert.throws(() => parseBackupJson('not json'));
  assert.throws(() => parseBackupJson('{"foo": 123}'));

  // URL safety checks
  assert.equal(safeExternalUrl('www.example.com'), 'https://www.example.com/');
  assert.equal(safeExternalUrl('javascript:alert(1)'), null);
  assert.equal(safeWhatsAppHref('98765 43210'), 'https://wa.me/919876543210');
  assert.ok(safeMapsHref('Whitefield, Bengaluru', '560066')?.includes('560066'));
});

// 5. Real messy Tesseract output symbol cleanup (from user screenshot)
test('tesseractService.cleanOcrText: removes icon/photo noise without corrupting real contact data', () => {
  const messy = `9. LARANA, INC P >] (
#80 eal esTare
JULIANA SILVA k
Marketing Manager -
@ 123-456-7890 ,
© hello@reallygreatsite.com
© reallygreatsite.com
© 123 Anywhere St., Any City`;

  const cleaned = cleanOcrText(messy);
  assert.ok(cleaned.includes('LARANA, INC'));
  assert.ok(!cleaned.includes('©'));
  assert.ok(!cleaned.includes('>]'));
  assert.ok(!cleaned.includes('#80'));
  assert.ok(cleaned.includes('JULIANA SILVA'));
  assert.ok(!cleaned.includes('JULIANA SILVA k'));
  assert.ok(cleaned.includes('Marketing Manager'));
  assert.ok(cleaned.includes('123-456-7890'));
  assert.ok(cleaned.includes('hello@reallygreatsite.com'));
  assert.ok(cleaned.includes('reallygreatsite.com'));
  assert.ok(cleaned.includes('123 Anywhere St., Any City'));
});

// 6. Selective LLM privacy filter & JSON validation
test('llmService: builds compact privacy-safe prompt and strictly validates JSON response', () => {
  const parsed = parseBusinessCardText(`LARANA, INC
REAL ESTATE
JULIANA SILVA
Marketing Manager
+123-456-7890
hello@reallygreatsite.com
reallygreatsite.com
123 Anywhere St., Any City`);

  assert.deepEqual(parsed.llmCandidateLines, [
    'LARANA, INC',
    'REAL ESTATE',
    'JULIANA SILVA',
    'Marketing Manager',
  ]);

  const prompt = buildLlmPrompt(parsed.llmCandidateLines);
  assert.ok(prompt.includes('JULIANA SILVA'));
  assert.ok(!prompt.includes('+123-456-7890'));
  assert.ok(!prompt.includes('hello@reallygreatsite.com'));
  assert.ok(!prompt.includes('reallygreatsite.com'));
  assert.ok(!prompt.includes('123 Anywhere St.'));

  const validated = parseAndValidateLlmResponse(`\`\`\`json
{
  "name": "JULIANA SILVA",
  "company": "LARANA, INC",
  "designation": "Marketing Manager",
  "industry": "REAL ESTATE",
  "extra": "should be ignored"
}
\`\`\``);
  assert.deepEqual(validated, {
    name: 'JULIANA SILVA',
    company: 'LARANA, INC',
    designation: 'Marketing Manager',
    industry: 'REAL ESTATE',
  });

  const withNull = parseAndValidateLlmResponse('{"name": null, "company": "Acme", "designation": "", "industry": "null"}');
  assert.deepEqual(withNull, {
    name: null,
    company: 'Acme',
    designation: null,
    industry: null,
  });

  assert.throws(() => parseAndValidateLlmResponse('Sorry, I cannot help.'));
});
