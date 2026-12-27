/**
 * 12 synthetic Indian business card text samples for testing fieldParser.ts.
 * These are purely fictional examples representing typical real-world layouts,
 * phone formats, PIN codes, job titles, and noisy OCR lines.
 */

export interface SampleCardCase {
  id: string;
  description: string;
  rawText: string;
  expected: {
    name?: string;
    designationIncludes?: string;
    companyIncludes?: string;
    industryIncludes?: string;
    mobile?: string;
    officePhone?: string;
    email?: string;
    website?: string;
    socialLinksIncludes?: string;
    pinCode?: string;
    addressIncludes?: string;
  };
}

export const SYNTHETIC_CARDS: SampleCardCase[] = [
  {
    id: 'card-01-bengaluru-it',
    description: 'Standard Bengaluru IT card from prompt example',
    rawText: `RAHUL SHARMA
Senior Software Engineer
ABC Technologies Pvt Ltd
+91 98765 43210
rahul@example.com
www.example.com
Whitefield, Bengaluru
Karnataka 560066`,
    expected: {
      name: 'Rahul Sharma',
      designationIncludes: 'Senior Software Engineer',
      companyIncludes: 'ABC Technologies',
      mobile: '+919876543210',
      officePhone: '',
      email: 'rahul@example.com',
      website: 'www.example.com',
      pinCode: '560066',
      addressIncludes: 'Bengaluru',
    },
  },
  {
    id: 'card-02-hyderabad-dual-phone',
    description: 'Card with both Indian mobile and 040 landline',
    rawText: `Priya Nair
Managing Director
Deccan Cloud Solutions LLP
Mob: +91-91234-56789
Tel: 040-23456789
priya.nair@deccancloud.in
https://deccancloud.in
Plot 14, Madhapur, Hyderabad
Telangana - 500081`,
    expected: {
      name: 'Priya Nair',
      designationIncludes: 'Managing Director',
      companyIncludes: 'Deccan Cloud Solutions',
      mobile: '+919123456789',
      officePhone: '040-23456789',
      email: 'priya.nair@deccancloud.in',
      website: 'https://deccancloud.in',
      pinCode: '500081',
      addressIncludes: 'Hyderabad',
    },
  },
  {
    id: 'card-03-mumbai-sales',
    description: 'Mumbai card with space-separated mobile and 022 office phone',
    rawText: `Vikram Deshmukh
Sales Executive
Apex Industries Private Limited
98201 44556
O: 022 4001 2345
vikram@apexind.co.in
www.apexind.co.in
Andheri East, Mumbai 400069`,
    expected: {
      name: 'Vikram Deshmukh',
      designationIncludes: 'Sales Executive',
      companyIncludes: 'Apex Industries',
      mobile: '+919820144556',
      officePhone: '022-4001-2345',
      email: 'vikram@apexind.co.in',
      website: 'www.apexind.co.in',
      pinCode: '400069',
      addressIncludes: 'Mumbai',
    },
  },
  {
    id: 'card-04-academic-professor',
    description: 'University professor card with Dr. prefix and no website',
    rawText: `Dr. Kavitha Reddy
Associate Professor
Sri Venkateswara Institute of Technology
+91 94401 22334
kavitha.reddy@svit.ac.in
Tirupati, Andhra Pradesh
PIN: 517502`,
    expected: {
      name: 'Dr. Kavitha Reddy',
      designationIncludes: 'Associate Professor',
      companyIncludes: 'Institute',
      mobile: '+919440122334',
      officePhone: '',
      email: 'kavitha.reddy@svit.ac.in',
      website: '',
      pinCode: '517502',
      addressIncludes: 'Andhra Pradesh',
    },
  },
  {
    id: 'card-05-startup-founder',
    description: 'Minimalist startup founder card with bare domain website',
    rawText: `ARJUN MENON
Co-Founder & CEO
NovaGrid Systems
+91 99001 77889
arjun@novagrid.io
novagrid.io
Indiranagar, Bengaluru 560038`,
    expected: {
      name: 'Arjun Menon',
      designationIncludes: 'CEO',
      companyIncludes: 'NovaGrid Systems',
      mobile: '+919900177889',
      email: 'arjun@novagrid.io',
      website: 'novagrid.io',
      pinCode: '560038',
    },
  },
  {
    id: 'card-06-chennai-enterprises-gst',
    description: 'Manufacturing card with GSTIN noise that must not become a phone number',
    rawText: `S. Karthikeyan
Founder
Kaveri Packaging Enterprises
GSTIN: 33AABCK1234F1Z5
Cell: 98400 11223
info@kaveripack.com
Guindy Industrial Estate, Chennai
Tamil Nadu 600032`,
    expected: {
      name: 'S. Karthikeyan',
      designationIncludes: 'Founder',
      companyIncludes: 'Kaveri Packaging Enterprises',
      mobile: '+919840011223',
      email: 'info@kaveripack.com',
      website: '', // Must NOT extract email domain kaveripack.com as website!
      pinCode: '600032',
      addressIncludes: 'Chennai',
    },
  },
  {
    id: 'card-07-pune-consultant',
    description: 'Consultant card with Bengaluru/Pune landline and formatted mobile',
    rawText: `Neha Kulkarni
Principal Consultant
BrightPath Advisory Services
M: +91 97654 32109
Ph: 020-25678901
neha@brightpath.in
www.brightpath.in
FC Road, Shivaji Nagar, Pune
Maharashtra 411005`,
    expected: {
      name: 'Neha Kulkarni',
      designationIncludes: 'Consultant',
      companyIncludes: 'BrightPath Advisory Services',
      mobile: '+919765432109',
      officePhone: '020-25678901',
      email: 'neha@brightpath.in',
      website: 'www.brightpath.in',
      pinCode: '411005',
      addressIncludes: 'Pune',
    },
  },
  {
    id: 'card-08-delhi-director',
    description: 'New Delhi corporate director card with space-split PIN code',
    rawText: `ROHIT VERMA
Director
Horizon Global Corporation
+91 98111 66778
011-41234567
r.verma@horizonglobal.com
https://www.horizonglobal.com
Connaught Place, New Delhi
110 001`,
    expected: {
      name: 'Rohit Verma',
      designationIncludes: 'Director',
      companyIncludes: 'Horizon Global Corporation',
      mobile: '+919811166778',
      officePhone: '011-41234567',
      email: 'r.verma@horizonglobal.com',
      website: 'https://www.horizonglobal.com',
      pinCode: '110001',
      addressIncludes: 'New Delhi',
    },
  },
  {
    id: 'card-09-kochi-clinic',
    description: 'Doctor card with hospital/clinic keyword and Kerala address',
    rawText: `Dr. Meera Thomas
Senior Surgeon
Lakeshore Diagnostics & Hospital
+91 98470 55443
meera@lakeshorecare.in
MG Road, Kochi, Kerala 682016`,
    expected: {
      name: 'Dr. Meera Thomas',
      designationIncludes: 'Surgeon',
      companyIncludes: 'Hospital',
      mobile: '+919847055443',
      email: 'meera@lakeshorecare.in',
      website: '',
      pinCode: '682016',
      addressIncludes: 'Kochi',
    },
  },
  {
    id: 'card-10-ahmedabad-pipe-separator',
    description: 'Card with OCR pipe separators and bullet symbols',
    rawText: `Harsh Patel
Operations Manager
Solstice Motors Pvt. Ltd.
+91 98250 33445 | harsh@solsticemotors.in
www.solsticemotors.in
SG Highway • Ahmedabad • Gujarat 380015`,
    expected: {
      name: 'Harsh Patel',
      designationIncludes: 'Manager',
      companyIncludes: 'Solstice Motors',
      mobile: '+919825033445',
      email: 'harsh@solsticemotors.in',
      website: 'www.solsticemotors.in',
      pinCode: '380015',
      addressIncludes: 'Ahmedabad',
    },
  },
  {
    id: 'card-11-international-client',
    description: 'International phone number with +1 prefix',
    rawText: `Ananya Gupta
Product Manager
CloudWave Labs Inc
+1 415 555 0199
ananya@cloudwavelabs.com
www.cloudwavelabs.com
Koramangala, Bengaluru 560034`,
    expected: {
      name: 'Ananya Gupta',
      designationIncludes: 'Product Manager',
      companyIncludes: 'CloudWave Labs Inc',
      mobile: '+14155550199',
      email: 'ananya@cloudwavelabs.com',
      website: 'www.cloudwavelabs.com',
      pinCode: '560034',
    },
  },
  {
    id: 'card-12-bengaluru-std-no-email',
    description: 'Local business card with only name, shop company, landline, and PIN',
    rawText: `Ramesh Rao
Proprietor
Rao Electronics Systems
080-26543210
Jayanagar 4th Block, Bengaluru 560011`,
    expected: {
      name: 'Ramesh Rao',
      designationIncludes: 'Proprietor',
      companyIncludes: 'Rao Electronics Systems',
      mobile: '',
      officePhone: '080-26543210',
      email: '',
      website: '',
      pinCode: '560011',
      addressIncludes: 'Bengaluru',
    },
  },
  {
    id: 'card-13-larana-real-estate',
    description: 'User sample card — REAL ESTATE must be industry, NOT person name',
    rawText: `LARANA, INC
REAL ESTATE
JULIANA SILVA
Marketing Manager
+123-456-7890
hello@reallygreatsite.com
reallygreatsite.com
123 Anywhere St., Any City`,
    expected: {
      name: 'Juliana Silva',
      companyIncludes: 'LARANA, INC',
      designationIncludes: 'Marketing Manager',
      industryIncludes: 'REAL ESTATE',
      mobile: '+1234567890',
      email: 'hello@reallygreatsite.com',
      website: 'reallygreatsite.com',
      addressIncludes: '123 Anywhere St.',
    },
  },
  {
    id: 'card-14-social-link',
    description: 'Card with LinkedIn profile link extracted separately from website',
    rawText: `Megha Rao
Product Designer
PixelCraft Studios
+91 98450 11223
megha@pixelcraft.in
linkedin.com/in/megha-rao
Bengaluru 560001`,
    expected: {
      name: 'Megha Rao',
      designationIncludes: 'Designer',
      companyIncludes: 'PixelCraft Studios',
      mobile: '+919845011223',
      email: 'megha@pixelcraft.in',
      socialLinksIncludes: 'linkedin.com/in/megha-rao',
      pinCode: '560001',
    },
  },
];
