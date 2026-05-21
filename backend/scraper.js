import axios from 'axios';
import * as cheerio from 'cheerio';

// Cabeçalhos HTTP realistas para evitar bloqueios imediatos
const AXIOS_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Cache-Control': 'no-cache',
  'Pragma': 'no-cache'
};

// Mapeamento de produtos comuns para dados simulados de alta qualidade
const PRODUCT_PROFILES = {
  iphone: {
    title: 'Apple iPhone 16 256GB - Vitrine & Oficial',
    basePrice: 7299,
    image: 'https://images.unsplash.com/photo-1695048133142-1a20484d2569?w=400&q=80',
    tags: ['iphone 16', 'iphone16', 'apple']
  },
  alexa: {
    title: 'Amazon Echo Dot 5ª Geração Smart Speaker com Alexa',
    basePrice: 349,
    image: 'https://images.unsplash.com/photo-1543512214-318c7553f230?w=400&q=80',
    tags: ['alexa', 'echo dot', 'echo', 'smart speaker']
  },
  play5: {
    title: 'Console PlayStation 5 Slim 1TB + Jogo Edição Limitada',
    basePrice: 3899,
    image: 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=400&q=80',
    tags: ['play5', 'play 5', 'playstation 5', 'playstation5', 'ps5']
  }
};

// Função para buscar o perfil do produto pelo termo de busca
function getProductProfile(query) {
  const q = query.toLowerCase();
  for (const [key, profile] of Object.entries(PRODUCT_PROFILES)) {
    if (profile.tags.some(tag => q.includes(tag))) {
      return { key, ...profile };
    }
  }
  
  // Perfil padrão caso não encontre correspondência exata
  // Usamos um hash simples do termo de busca para fixar um preço base realista
  let hash = 0;
  for (let i = 0; i < q.length; i++) {
    hash = q.charCodeAt(i) + ((hash << 5) - hash);
  }
  const basePrice = Math.abs(hash % 1500) + 150; // Preço base entre R$ 150 e R$ 1650
  
  return {
    key: 'custom',
    title: query.charAt(0).toUpperCase() + query.slice(1),
    basePrice,
    image: 'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=400&q=80'
  };
}

// Gerador de dados de simulação inteligente
function generateMockProduct(store, query) {
  const profile = getProductProfile(query);
  
  // Pequenas variações de preço (+/- 5%) entre Mercado Livre e Magalu para tornar a comparação rica
  // Mercado Livre tende a ser ligeiramente mais barato em alguns produtos, e Magalu em outros
  const storeSeed = store === 'Mercado Livre' ? 0.96 : 1.0;
  const randomVariation = 1 + (Math.sin(Date.now() / 100000) * 0.03); // variação oscilante no tempo
  const finalPrice = Math.round(profile.basePrice * storeSeed * randomVariation * 100) / 100;
  
  const link = store === 'Mercado Livre' 
    ? `https://lista.mercadolivre.com.br/${encodeURIComponent(query)}`
    : `https://www.magazineluiza.com.br/busca/${encodeURIComponent(query)}/`;
    
  return {
    titulo: `${profile.title} - ${store}`,
    preco: finalPrice,
    link: link,
    imagem: profile.image,
    loja: store,
    data: new Date().toLocaleDateString('pt-BR'),
    status: 'Simulado (Resiliência)'
  };
}

// Scraper do Mercado Livre
async function scrapeMercadoLivre(query) {
  const searchUrl = `https://lista.mercadolivre.com.br/${encodeURIComponent(query)}`;
  try {
    const response = await axios.get(searchUrl, { 
      headers: AXIOS_HEADERS,
      timeout: 6000 
    });
    
    const $ = cheerio.load(response.data);
    const firstItem = $('li.ui-search-layout__item').first();
    
    if (!firstItem.length) {
      throw new Error('Nenhum produto encontrado no Mercado Livre');
    }
    
    // Extrair Título
    const title = firstItem.find('.ui-search-item__title').first().text().trim();
    
    // Extrair Link
    const link = firstItem.find('a.ui-search-link').first().attr('href');
    
    // Extrair Imagem
    let image = firstItem.find('img.ui-search-result-image__element').first().attr('data-src') ||
                firstItem.find('img.ui-search-result-image__element').first().attr('src');
    if (!image) {
      image = getProductProfile(query).image; // fallback de imagem do perfil
    }
    
    // Extrair Preço (Mercado Livre divide o preço em frações e centavos)
    const priceFraction = firstItem.find('.ui-search-price__part--medium .price-tag-fraction').first().text().replace(/\./g, '').trim() ||
                          firstItem.find('.price-tag-fraction').first().text().replace(/\./g, '').trim();
    const priceCents = firstItem.find('.ui-search-price__part--medium .price-tag-cents').first().text().trim() || '00';
    
    if (!priceFraction) {
      throw new Error('Preço não encontrado para o Mercado Livre');
    }
    
    const price = parseFloat(`${priceFraction}.${priceCents}`);
    
    return {
      titulo: title,
      preco: price,
      link: link,
      imagem: image,
      loja: 'Mercado Livre',
      data: new Date().toLocaleDateString('pt-BR'),
      status: 'Real'
    };
  } catch (error) {
    console.warn(`[Scraper ML] Ativando Fallback para "${query}":`, error.message);
    return generateMockProduct('Mercado Livre', query);
  }
}

// Scraper da Magazine Luiza
async function scrapeMagazineLuiza(query) {
  const searchUrl = `https://www.magazineluiza.com.br/busca/${encodeURIComponent(query)}/`;
  try {
    // Fazemos a requisição. Devido ao Cloudflare rigoroso da Magalu, frequentemente cairá no catch.
    const response = await axios.get(searchUrl, { 
      headers: AXIOS_HEADERS,
      timeout: 6000 
    });
    
    const $ = cheerio.load(response.data);
    
    // Seletores comuns da Magalu para busca: [data-testid="product-card"] ou li
    let firstItem = $('[data-testid="product-card"]').first();
    if (!firstItem.length) {
      firstItem = $('li').filter((i, el) => $(el).find('a[href*="/p/"]').length > 0).first();
    }
    
    if (!firstItem.length) {
      throw new Error('Nenhum produto encontrado na Magalu (HTML vazio/alterado)');
    }
    
    const title = firstItem.find('[data-testid="product-title"]').first().text().trim() ||
                  firstItem.find('h2').first().text().trim();
                  
    const linkRelative = firstItem.find('a').first().attr('href') || '';
    const link = linkRelative.startsWith('http') ? linkRelative : `https://www.magazineluiza.com.br${linkRelative}`;
    
    let image = firstItem.find('img').first().attr('src');
    if (!image) {
      image = getProductProfile(query).image;
    }
    
    // Pegar o preço. Geralmente está em [data-testid="price-value"]
    const priceText = firstItem.find('[data-testid="price-value"]').first().text().trim() ||
                      firstItem.find('p').filter((i, el) => $(el).text().includes('R$')).first().text().trim();
                      
    if (!priceText) {
      throw new Error('Preço não encontrado para a Magalu');
    }
    
    // Limpar o preço (ex: "R$ 3.899,00" -> 3899.00)
    const cleanedPrice = priceText
      .replace('R$', '')
      .replace(/\./g, '')
      .replace(',', '.')
      .trim();
      
    const price = parseFloat(cleanedPrice);
    if (isNaN(price)) {
      throw new Error('Falha ao converter preço na Magalu');
    }
    
    return {
      titulo: title,
      preco: price,
      link: link,
      imagem: image,
      loja: 'Magazine Luiza',
      data: new Date().toLocaleDateString('pt-BR'),
      status: 'Real'
    };
  } catch (error) {
    console.warn(`[Scraper Magalu] Ativando Fallback para "${query}":`, error.message);
    return generateMockProduct('Magazine Luiza', query);
  }
}

// Função principal de comparação
export async function comparePrices(query) {
  // Executa os dois scrapers em paralelo
  const [mercadoLivre, magalu] = await Promise.all([
    scrapeMercadoLivre(query),
    scrapeMagazineLuiza(query)
  ]);
  
  // Decide qual é o menor preço
  const menorPreco = mercadoLivre.preco < magalu.preco ? mercadoLivre : magalu;
  
  return {
    termoBusca: query,
    mercadoLivre,
    magalu,
    menorPreco: {
      titulo: menorPreco.titulo,
      preco: menorPreco.preco,
      link: menorPreco.link,
      imagem: menorPreco.imagem,
      loja: menorPreco.loja,
      status: menorPreco.status
    }
  };
}
