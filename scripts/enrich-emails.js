/**
 * Email Enrichment Script
 * Adds verified emails to lead database
 * 
 * Supports:
 * - Tomba.io (500 free emails/month)
 * - Hunter.io (25 free emails/month)
 * - Clearbit (company data)
 * 
 * Setup:
 * 1. Get free API keys from tomba.io or hunter.io
 * 2. Add to .env file
 * 3. Run: node enrich-emails.js
 */

require('dotenv').config();
const https = require('https');
const fs = require('fs');

// API Keys
const TOMBA_API_KEY = process.env.TOMBA_API_KEY;
const TOMBA_SECRET = process.env.TOMBA_SECRET;
const HUNTER_API_KEY = process.env.HUNTER_API_KEY;
const CLEARBIT_API_KEY = process.env.CLEARBIT_API_KEY;

// Rate limiting
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Generic fetch
function fetch(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      timeout: 15000,
      headers: { 'User-Agent': 'LeadEnricher/1.0', ...headers }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
  });
}

/**
 * Find email using Tomba.io
 */
async function findEmailTomba(domain, firstName, lastName) {
  if (!TOMBA_API_KEY || !TOMBA_SECRET) {
    return null;
  }
  
  try {
    const url = `https://api.tomba.io/v1/email-finder?domain=${domain}&first_name=${firstName}&last_name=${lastName}`;
    const { data } = await fetch(url, {
      'X-Tomba-Key': TOMBA_API_KEY,
      'X-Tomba-Secret': TOMBA_SECRET,
    });
    
    if (data?.data?.email) {
      return {
        email: data.data.email,
        confidence: data.data.score,
        source: 'tomba',
      };
    }
  } catch (error) {
    console.error('Tomba error:', error.message);
  }
  
  return null;
}

/**
 * Find email using Hunter.io
 */
async function findEmailHunter(domain, firstName, lastName) {
  if (!HUNTER_API_KEY) {
    return null;
  }
  
  try {
    const url = `https://api.hunter.io/v2/email-finder?domain=${domain}&first_name=${firstName}&last_name=${lastName}&api_key=${HUNTER_API_KEY}`;
    const { data } = await fetch(url);
    
    if (data?.data?.email) {
      return {
        email: data.data.email,
        confidence: data.data.score,
        source: 'hunter',
      };
    }
  } catch (error) {
    console.error('Hunter error:', error.message);
  }
  
  return null;
}

/**
 * Get company data from Clearbit
 */
async function getCompanyData(domain) {
  if (!CLEARBIT_API_KEY) {
    return null;
  }
  
  try {
    const url = `https://company.clearbit.com/v2/companies/find?domain=${domain}`;
    const { data } = await fetch(url, {
      'Authorization': `Bearer ${CLEARBIT_API_KEY}`,
    });
    
    if (data) {
      return {
        name: data.name,
        logo: data.logo,
        domain: data.domain,
        industry: data.category?.industry,
        employees: data.metrics?.employees,
        revenue: data.metrics?.annualRevenue,
        founded: data.foundedYear,
        location: data.location,
        linkedin: data.linkedin?.handle,
        twitter: data.twitter?.handle,
        description: data.description,
        tech: data.tech,
      };
    }
  } catch (error) {
    console.error('Clearbit error:', error.message);
  }
  
  return null;
}

/**
 * Guess email patterns (fallback)
 */
function guessEmailPatterns(domain, firstName, lastName) {
  const patterns = [
    { pattern: '{first}@{domain}', email: `${firstName.toLowerCase()}@${domain}` },
    { pattern: '{first}.{last}@{domain}', email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@${domain}` },
    { pattern: '{first_last}@{domain}', email: `${firstName.toLowerCase()}${lastName.toLowerCase()}@${domain}` },
    { pattern: '{f}.{last}@{domain}', email: `${firstName[0].toLowerCase()}.${lastName.toLowerCase()}@${domain}` },
    { pattern: '{first}{l}@{domain}', email: `${firstName.toLowerCase()}${lastName[0].toLowerCase()}@${domain}` },
  ];
  
  return patterns.map(p => ({
    ...p,
    confidence: 30, // Low confidence for guessed emails
    source: 'pattern',
  }));
}

/**
 * Validate email using Disify (free)
 */
async function validateEmail(email) {
  try {
    const { data } = await fetch(`https://disify.com/api/email/${email}`);
    return {
      email,
      valid: data.format === true && data.disposable === false,
      format: data.format,
      disposable: data.disposable,
      domain: data.domain,
    };
  } catch (error) {
    return { email, valid: false, error: error.message };
  }
}

/**
 * Enrich leads with emails
 */
async function enrichLeads(inputFile, outputFile) {
  console.log('='.repeat(60));
  console.log('  EMAIL ENRICHMENT');
  console.log('='.repeat(60));
  
  // Check API availability
  console.log('\n📡 Checking APIs:');
  console.log(`   Tomba: ${TOMBA_API_KEY ? '✅ Configured' : '❌ Not configured'}`);
  console.log(`   Hunter: ${HUNTER_API_KEY ? '✅ Configured' : '❌ Not configured'}`);
  console.log(`   Clearbit: ${CLEARBIT_API_KEY ? '✅ Configured' : '❌ Not configured'}`);
  
  if (!TOMBA_API_KEY && !HUNTER_API_KEY) {
    console.log('\n⚠️  No email finder API configured!');
    console.log('   Get free API keys:');
    console.log('   - Tomba: https://tomba.io (500 free/month)');
    console.log('   - Hunter: https://hunter.io (25 free/month)');
    console.log('\n   Continuing with pattern-based guessing...');
  }
  
  // Load leads
  let leads = [];
  try {
    const raw = fs.readFileSync(inputFile, 'utf8');
    leads = JSON.parse(raw).leads || JSON.parse(raw);
    console.log(`\n📥 Loaded ${leads.length} leads from ${inputFile}`);
  } catch (error) {
    console.error(`\n❌ Error loading ${inputFile}:`, error.message);
    console.log('   Run scraper-v2.js first to generate leads.');
    return;
  }
  
  // Enrich each lead
  console.log('\n🔄 Enriching leads...\n');
  
  const enriched = [];
  let found = 0;
  let guessed = 0;
  
  for (let i = 0; i < leads.length; i++) {
    const lead = leads[i];
    const domain = lead.domain || lead.website?.replace('https://', '').replace('http://', '').split('/')[0];
    const name = lead.company_name || lead.name || '';
    
    console.log(`[${i + 1}/${leads.length}] ${domain || name}`);
    
    if (!domain) {
      enriched.push({ ...lead, email: null, email_status: 'no_domain' });
      continue;
    }
    
    // Get company data from Clearbit
    if (CLEARBIT_API_KEY) {
      const companyData = await getCompanyData(domain);
      if (companyData) {
        lead.company_data = companyData;
        console.log(`   └─ Clearbit: Found company data`);
      }
      await sleep(300);
    }
    
    // Try to find email
    let emailResult = null;
    
    // Try Tomba first (higher free tier)
    if (TOMBA_API_KEY) {
      emailResult = await findEmailTomba(domain, 'contact', 'info');
      if (emailResult) {
        console.log(`   └─ Tomba: ${emailResult.email} (${emailResult.confidence}%)`);
        found++;
      }
      await sleep(600); // Rate limit
    }
    
    // Try Hunter if Tomba failed
    if (!emailResult && HUNTER_API_KEY) {
      emailResult = await findEmailHunter(domain, 'contact', 'info');
      if (emailResult) {
        console.log(`   └─ Hunter: ${emailResult.email} (${emailResult.confidence}%)`);
        found++;
      }
      await sleep(600);
    }
    
    // Guess patterns as fallback
    if (!emailResult) {
      const patterns = guessEmailPatterns(domain, 'contact', 'info');
      emailResult = patterns[0]; // Use first pattern
      console.log(`   └─ Pattern: ${emailResult.email} (guessed)`);
      guessed++;
    }
    
    // Validate email
    if (emailResult?.email) {
      const validation = await validateEmail(emailResult.email);
      emailResult.valid = validation.valid;
      emailResult.validation = validation;
      await sleep(200);
    }
    
    enriched.push({
      ...lead,
      email: emailResult?.email,
      email_confidence: emailResult?.confidence,
      email_source: emailResult?.source,
      email_valid: emailResult?.valid,
    });
  }
  
  // Save results
  const output = {
    enriched_at: new Date().toISOString(),
    total: enriched.length,
    found,
    guessed,
    leads: enriched,
  };
  
  fs.writeFileSync(outputFile, JSON.stringify(output, null, 2));
  
  console.log('\n' + '='.repeat(60));
  console.log('  RESULTS');
  console.log('='.repeat(60));
  console.log(`  Total leads: ${enriched.length}`);
  console.log(`  Emails found: ${found}`);
  console.log(`  Emails guessed: ${guessed}`);
  console.log(`  Output: ${outputFile}`);
  console.log('='.repeat(60));
}

// Run
const inputFile = process.argv[2] || 'dutch-tech-leads.json';
const outputFile = process.argv[3] || 'dutch-tech-leads-enriched.json';

enrichLeads(inputFile, outputFile).catch(console.error);