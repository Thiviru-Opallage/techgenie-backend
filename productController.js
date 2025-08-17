const axios = require('axios');
const { getUSDtoLKRRate } = require('../utils/convertCurrency');

// Helper to pick the products array from different API response shapes
function pickProductsArray(apiData) {
  if (!apiData) return [];
  if (Array.isArray(apiData.products)) return apiData.products;
  if (Array.isArray(apiData.product_results)) return apiData.product_results;
  if (apiData.data) {
    if (Array.isArray(apiData.data.products)) return apiData.data.products;
    if (Array.isArray(apiData.data.product_results)) return apiData.data.product_results;
  }
  return [];
}

// Helper to format numbers with commas
function formatNumberWithCommas(x) {
  const parts = x.toString().split(".");
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return parts.join(".");
}

async function searchProductsOnRapidAPI({ category, features, priceRangeLKR, useCase }) {
  // Build search query
  const queryParts = [];
  if (category) queryParts.push(String(category));
  if (features && Array.isArray(features)) queryParts.push(...features.map(String));
  else if (features) queryParts.push(String(features));
  if (useCase) queryParts.push(String(useCase));
  const query = queryParts.join(' ').trim();

  console.log('[ProductFinder] RapidAPI search query =>', query || '(empty)');

  const options = {
    method: 'GET',
    url: 'https://real-time-product-search.p.rapidapi.com/search',
    params: { q: query || 'electronics', country: 'US', language: 'en' },
    headers: {
      'X-RapidAPI-Key': process.env.RAPIDAPI_KEY,
      'X-RapidAPI-Host': process.env.RAPIDAPI_HOST || 'real-time-product-search.p.rapidapi.com',
    },
    timeout: 15000,
  };

  try {
    // Get USD → LKR rate
    let usdToLkrRate = null;
    try {
      usdToLkrRate = await getUSDtoLKRRate();
      console.log('[ProductFinder] USD→LKR rate:', usdToLkrRate);
    } catch (rateErr) {
      console.warn('[ProductFinder] USD→LKR fetch failed (will skip price filter):', rateErr?.message);
    }

    const response = await axios.request(options);
    console.log('[ProductFinder] RapidAPI keys:', Object.keys(response.data || {}));
    console.log('[ProductFinder] Full API response:', JSON.stringify(response.data, null, 2));

    const rawProducts = pickProductsArray(response.data);
    if (!Array.isArray(rawProducts)) {
      console.error('[ProductFinder] Unexpected API shape:', JSON.stringify(response.data)?.slice(0, 400));
      return [];
    }

    // Normalized mapping with robust price extraction
    const normalized = rawProducts.map((item) => {
      let priceText = '';

      // Price extraction priority
      if (item.offer && item.offer.price) priceText = item.offer.price;
      else if (Array.isArray(item.typical_price_range) && item.typical_price_range.length)
        priceText = item.typical_price_range[item.typical_price_range.length - 1]; // pick max
      else if (item.product_price) priceText = item.product_price;
      else if (item.price) priceText = item.price;
      else if (item.offer_price) priceText = item.offer_price;

      // Extract numeric USD
      let priceUSD = null;
      if (typeof priceText === 'string') {
        const match = priceText.match(/[\d,.]+/);
        if (match) priceUSD = parseFloat(match[0].replace(/,/g, ''));
      } else if (typeof priceText === 'number') {
        priceUSD = priceText;
      }

      // Sanity check
      if (priceUSD != null && priceUSD < 10) priceUSD = null;

      // Convert to LKR
      let priceLKR = null;
      if (priceUSD != null && usdToLkrRate) {
        priceLKR = priceUSD * usdToLkrRate;
      }

      const priceFormatted =
        priceLKR != null
          ? `රු ${formatNumberWithCommas(priceLKR.toFixed(2))}`
          : priceUSD != null
          ? `$${formatNumberWithCommas(priceUSD.toFixed(2))}`
          : 'N/A';

      // Image selection
      const imageUrl =
        item.product_photo ||
        item.imageUrl ||
        (Array.isArray(item.product_photos) && item.product_photos[0]) ||
        (Array.isArray(item.images) && item.images[0]?.url) ||
        item.thumbnail ||
        '';

      return {
        title: item.product_title || item.title || 'No title',
        priceUSD: priceUSD ?? null,
        priceLKR: priceLKR,
        priceFormatted,
        link: item.product_url || item.url || '#',
        thumbnail: imageUrl,
        rating: item.product_rating || item.rating || null,
        source: item.source || item.merchant || 'Unknown',
      };
    });

    // Apply price filtering if LKR range exists
    let output = normalized;
    if (priceRangeLKR && typeof priceRangeLKR === 'object' && usdToLkrRate) {
      const { min = 0, max = Infinity } = priceRangeLKR;
      output = normalized.filter(
        (p) => typeof p.priceLKR === 'number' && p.priceLKR >= min && p.priceLKR <= max
      );
    } else if (priceRangeLKR && !usdToLkrRate) {
      console.warn('[ProductFinder] Skipping price filter because currency rate is unavailable.');
    }

    console.log(`[ProductFinder] Returning ${output.length}/${normalized.length} products`);
    return output;

  } catch (error) {
    if (error.response) {
      console.error(
        '[ProductFinder] RapidAPI error:',
        error.response.status,
        JSON.stringify(error.response.data)?.slice(0, 400)
      );
    } else {
      console.error('[ProductFinder] RapidAPI error:', error.message);
    }
    return [];
  }
}

module.exports = { searchProductsOnRapidAPI };
