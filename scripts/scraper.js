/**
 * Lead Database Generator v2
 * Uses WORKING free APIs only
 * 
 * Data sources:
 * - GitHub API: Find companies by their repos
 * - Wikidata: Company information
 * - SEC EDGAR: US public company data
 * - CoinGecko: Crypto/fintech companies
 * - Dutch Postcode: Validate Dutch addresses
 */

const https = require('https');

// Rate limiting
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Fetch helper
function fetch(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      timeout: 15000,
      headers: { 'User-Agent': 'LeadGenerator/1.0', ...headers }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, data: data });
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
  });
}

/**
 * Search GitHub for Dutch tech companies
 */
async function findDutchTechCompanies(keyword = 'dutch', limit = 30) {
  const companies = [];
  
  try {
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(keyword)}+language:javascript&sort=stars&per_page=${limit}`;
    const { data } = await fetch(url);
    
    if (data.items) {
      for (const repo of data.items) {
        if (repo.owner && repo.owner.type === 'Organization') {
          companies.push({
            name: repo.owner.login,
            github: repo.owner.html_url,
            avatar: repo.owner.avatar_url,
            repo: repo.full_name,
            stars: repo.stargazers_count,
            language: repo.language,
            description: repo.description,
          });
        }
        await sleep(100);
      }
    }
  } catch (error) {
    console.error('GitHub error:', error.message);
  }
  
  return companies;
}

/**
 * Get company from Wikidata
 */
async function getWikidataCompany(entityId) {
  try {
    const url = `https://www.wikidata.org/wiki/Special:EntityData/${entityId}.json`;
    const { data } = await fetch(url);
    const entity = data.entities[entityId];
    
    return {
      id: entityId,
      label: entity.labels?.en?.value || 'Unknown',
      description: entity.descriptions?.en?.value || '',
      website: entity.claims?.P856?.[0]?.mainsnak?.datavalue?.value,
      headquarters: entity.claims?.P159?.[0]?.mainsnak?.datavalue?.value,
    };
  } catch (error) {
    return null;
  }
}

/**
 * Get public company data from SEC EDGAR
 */
async function getSECCompany(ticker) {
  // CIK mapping for common tickers
  const tickerToCIK = {
    'AAPL': '0000320193',
    'MSFT': '0000789019',
    'GOOGL': '0001652044',
    'AMZN': '0001018724',
    'META': '0001326801',
    'TSLA': '0001318605',
    'NVDA': '0001045810',
  };
  
  const cik = tickerToCIK[ticker];
  if (!cik) return null;
  
  try {
    const url = `https://data.sec.gov/submissions/CIK${cik}.json`;
    const { data } = await fetch(url, { 'User-Agent': 'LeadGenerator/1.0 (contact@example.com)' });
    
    return {
      ticker,
      name: data.name,
      sic: data.sic,
      sicDescription: data.sicDescription,
      fiscalYearEnd: data.fiscalYearEnd,
      state: data.stateOfIncorporation,
      ein: data.ein,
      website: data.website,
      phone: data.phone,
      addresses: data.addresses,
    };
  } catch (error) {
    return null;
  }
}

/**
 * Get crypto/fintech companies from CoinGecko
 */
async function getCryptoExchanges() {
  const exchanges = [];
  
  try {
    const url = 'https://api.coingecko.com/api/v3/exchanges?per_page=20';
    const { data } = await fetch(url);
    
    for (const exchange of data || []) {
      exchanges.push({
        id: exchange.id,
        name: exchange.name,
        year_established: exchange.year_established,
        country: exchange.country,
        url: exchange.url,
        trust_score: exchange.trust_score,
        trade_volume_24h_btc: exchange.trade_volume_24h_btc,
      });
    }
  } catch (error) {
    console.error('CoinGecko error:', error.message);
  }
  
  return exchanges;
}

/**
 * Validate email
 */
async function validateEmail(email) {
  try {
    const url = `https://disify.com/api/email/${encodeURIComponent(email)}`;
    const { data } = await fetch(url);
    return {
      email,
      valid: data.format === true,
      disposable: data.disposable === true,
      domain: data.domain,
    };
  } catch (error) {
    return { email, valid: false, error: error.message };
  }
}

/**
 * Geolocate IP
 */
async function geolocateIP(ip) {
  try {
    const url = `http://ip-api.com/json/${ip}`;
    const { data } = await fetch(url);
    
    if (data.status === 'success') {
      return {
        country: data.country,
        countryCode: data.countryCode,
        region: data.regionName,
        city: data.city,
        isp: data.isp,
        org: data.org,
        timezone: data.timezone,
      };
    }
  } catch (error) {
    return null;
  }
}

/**
 * Generate Dutch business leads from multiple sources
 */
async function generateDutchLeads() {
  console.log('🇳🇱 Generating Dutch Business Leads...\n');
  
  const leads = [];
  
  // 1. GitHub: Find Dutch tech companies
  console.log('1️⃣ Searching GitHub for Dutch tech companies...');
  const githubCompanies = await findDutchTechCompanies('netherlands', 50);
  console.log(`   Found ${githubCompanies.length} organizations`);
  leads.push(...githubCompanies.map(c => ({ ...c, source: 'github', type: 'tech' })));
  
  await sleep(1000);
  
  // 2. CoinGecko: Find Dutch crypto/fintech
  console.log('\n2️⃣ Searching CoinGecko for crypto exchanges...');
  const cryptoExchanges = await getCryptoExchanges();
  const dutchCrypto = cryptoExchanges.filter(e => e.country === 'Netherlands' || e.country === 'NL');
  console.log(`   Found ${dutchCrypto.length} Dutch exchanges`);
  leads.push(...dutchCrypto.map(e => ({ 
    name: e.name, 
    url: e.url, 
    year: e.year_established,
    source: 'coingecko', 
    type: 'fintech' 
  })));
  
  return leads;
}

/**
 * Generate public company leads from SEC
 */
async function generatePublicCompanyLeads() {
  console.log('\n📊 Generating Public Company Leads from SEC...\n');
  
  const tickers = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META', 'TSLA', 'NVDA'];
  const leads = [];
  
  for (const ticker of tickers) {
    console.log(`   Fetching ${ticker}...`);
    const company = await getSECCompany(ticker);
    if (company) {
      leads.push({ ...company, source: 'sec', type: 'public' });
    }
    await sleep(200);
  }
  
  return leads;
}

// Export to CSV
function toCSV(leads) {
  if (leads.length === 0) return '';
  
  const headers = Object.keys(leads[0]).filter(k => leads[0][k] !== undefined && leads[0][k] !== null);
  const rows = leads.map(l => 
    headers.map(h => {
      const val = String(l[h] || '');
      return val.includes(',') || val.includes('"') ? `"${val.replace(/"/g, '""')}"` : val;
    }).join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

// Export to JSON
function toJSON(leads, category) {
  return JSON.stringify({
    category,
    count: leads.length,
    generated_at: new Date().toISOString(),
    leads
  }, null, 2);
}

// Main
async function main() {
  console.log('='.repeat(60));
  console.log('  LEAD DATABASE GENERATOR v2');
  console.log('  Using FREE APIs only');
  console.log('='.repeat(60) + '\n');
  
  const fs = require('fs');
  
  // Generate leads
  const dutchLeads = await generateDutchLeads();
  const publicLeads = await generatePublicCompanyLeads();
  
  // Export
  if (dutchLeads.length > 0) {
    fs.writeFileSync('dutch-tech-leads.json', toJSON(dutchLeads, 'Dutch Tech Companies'));
    fs.writeFileSync('dutch-tech-leads.csv', toCSV(dutchLeads));
    console.log(`\n📁 Dutch leads exported: ${dutchLeads.length} companies`);
  }
  
  if (publicLeads.length > 0) {
    fs.writeFileSync('public-company-leads.json', toJSON(publicLeads, 'Public Companies'));
    fs.writeFileSync('public-company-leads.csv', toCSV(publicLeads));
    console.log(`📁 Public company leads exported: ${publicLeads.length} companies`);
  }
  
  console.log('\n' + '='.repeat(60));
  console.log('  NEXT STEPS TO INCREASE VALUE:');
  console.log('');
  console.log('  1. Add Tomba/Hunter API for email enrichment');
  console.log('  2. Add Clearbit for company logos & size');
  console.log('  3. Add Shodan for tech stack detection');
  console.log('  4. Manual research for decision maker names');
  console.log('  5. Create Gumroad listing');
  console.log('='.repeat(60));
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = { 
  findDutchTechCompanies, 
  getSECCompany, 
  getCryptoExchanges, 
  validateEmail,
  geolocateIP 
};