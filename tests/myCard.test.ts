import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWhatsAppUrl,
  generateMyCardVCard,
  generateWhatsAppCardMessage,
  getFirstName,
  hasMyCardDetails,
  normalizeWhatsAppNumber,
} from '../src/services/myCardService.ts';
import type { MyCardProfile } from '../src/types/contact.ts';

const sampleMyCard: MyCardProfile = {
  fullName: 'Charan E J',
  designation: 'Software Developer',
  company: 'ABC Technologies',
  mobile: '+91 98765 43210',
  email: 'charan@example.com',
  website: 'www.example.com',
  linkedin: 'linkedin.com/in/example',
  address: 'Bengaluru, India',
  introMessage: 'It was a pleasure connecting with you.',
  updatedAt: 1700000000000,
};

test('myCardService: normalizes Indian and international WhatsApp phone numbers', () => {
  // Indian formats
  assert.equal(normalizeWhatsAppNumber('9876543210'), '919876543210');
  assert.equal(normalizeWhatsAppNumber('98765 43210'), '919876543210');
  assert.equal(normalizeWhatsAppNumber('+91 98765-43210'), '919876543210');
  assert.equal(normalizeWhatsAppNumber('09876543210'), '919876543210');
  assert.equal(normalizeWhatsAppNumber('0091 98765 43210'), '919876543210');

  // International formats preserved
  assert.equal(normalizeWhatsAppNumber('+1 (415) 555-0199'), '14155550199');
  assert.equal(normalizeWhatsAppNumber('+44 7700 900077'), '447700900077');
  assert.equal(normalizeWhatsAppNumber('+971-50-123-4567'), '971501234567');

  // Missing / invalid numbers rejected
  assert.equal(normalizeWhatsAppNumber(''), '');
  assert.equal(normalizeWhatsAppNumber('   '), '');
  assert.equal(normalizeWhatsAppNumber('12345'), '');
  assert.equal(normalizeWhatsAppNumber('12345678901234567'), '');
});

test('myCardService: extracts first name and strips titles cleanly', () => {
  assert.equal(getFirstName('Juliana Silva'), 'Juliana');
  assert.equal(getFirstName('Dr. Kavitha Reddy'), 'Kavitha');
  assert.equal(getFirstName('Mr. Rahul'), 'Rahul');
  assert.equal(getFirstName(''), '');
});

test('myCardService: generates personalized WhatsApp message and skips empty fields', () => {
  const fullMsg = generateWhatsAppCardMessage('Juliana Silva', sampleMyCard);
  assert.ok(fullMsg.includes('Hi Juliana 👋'));
  assert.ok(fullMsg.includes('It was a pleasure connecting with you.'));
  assert.ok(fullMsg.includes('*Charan E J*'));
  assert.ok(fullMsg.includes('Software Developer'));
  assert.ok(fullMsg.includes('ABC Technologies'));
  assert.ok(fullMsg.includes('📞 +91 98765 43210'));
  assert.ok(fullMsg.includes('📧 charan@example.com'));
  assert.ok(fullMsg.includes('🌐 www.example.com'));
  assert.ok(fullMsg.includes('🔗 linkedin.com/in/example'));
  assert.ok(fullMsg.includes('📍 Bengaluru, India'));
  assert.ok(fullMsg.includes('Best regards,\nCharan E J'));

  // Minimal card with empty optional fields
  const minimal: MyCardProfile = {
    fullName: 'Charan',
    designation: '',
    company: '',
    mobile: '9876543210',
    email: '',
    website: '',
    linkedin: '',
    address: '',
    introMessage: 'Great meeting you at the hackathon!',
    updatedAt: 1,
  };
  const minMsg = generateWhatsAppCardMessage('', minimal);
  assert.ok(minMsg.includes('Hi there 👋'));
  assert.ok(minMsg.includes('Great meeting you at the hackathon!'));
  assert.ok(!minMsg.includes('📧'));
  assert.ok(!minMsg.includes('🌐'));
  assert.ok(!minMsg.includes('🔗'));
  assert.ok(!minMsg.includes('📍'));
});

test('myCardService: buildWhatsAppUrl encodes emojis, formatting, and special characters', () => {
  const msg = 'Hi A&B 👋\n*Charan*\nPrice: 100%';
  const url = buildWhatsAppUrl('+91 (98765) 43210', msg);
  assert.ok(url?.startsWith('https://wa.me/919876543210?text='));
  assert.ok(url?.includes(encodeURIComponent(msg)));

  // Round-trip decode must preserve exact emojis & newlines
  const queryText = new URL(url!).searchParams.get('text');
  assert.equal(queryText, msg);

  // Missing recipient phone returns null
  assert.equal(buildWhatsAppUrl('', msg), null);
});

test('myCardService: generates valid vCard 3.0 and skips empty fields', () => {
  const vcf = generateMyCardVCard(sampleMyCard);
  assert.ok(vcf.includes('BEGIN:VCARD'));
  assert.ok(vcf.includes('VERSION:3.0'));
  assert.ok(vcf.includes('FN:Charan E J'));
  assert.ok(vcf.includes('ORG:ABC Technologies'));
  assert.ok(vcf.includes('TITLE:Software Developer'));
  assert.ok(vcf.includes('TEL;TYPE=CELL:+919876543210'));
  assert.ok(vcf.includes('EMAIL:charan@example.com'));
  assert.ok(vcf.includes('URL:https://www.example.com'));
  assert.ok(vcf.includes('URL;TYPE=LinkedIn:https://linkedin.com/in/example'));
  assert.ok(vcf.includes('END:VCARD'));

  assert.equal(hasMyCardDetails(null), false);
  assert.equal(hasMyCardDetails(sampleMyCard), true);
});
