import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { comparePrices } from './scraper.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Garantir que a pasta de dados e o arquivo history.json existam
const dataDir = path.join(__dirname, 'data');
const historyFilePath = path.join(dataDir, 'history.json');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

if (!fs.existsSync(historyFilePath)) {
  fs.writeFileSync(historyFilePath, JSON.stringify([], null, 2), 'utf-8');
}

// Função para padronizar o nome do produto para agrupamento no histórico
function standardizeProductName(query) {
  const q = query.toLowerCase().trim();
  if (q.includes('play') || q.includes('ps5') || q.includes('playstation')) {
    return 'PlayStation 5';
  }
  if (q.includes('iphone 16')) {
    return 'iPhone 16 256GB';
  }
  if (q.includes('alexa') || q.includes('echo')) {
    return 'Alexa Echo Dot';
  }
  // Retorna com capitalização de título
  return query
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

// Endpoint 1: Comparar e buscar ofertas
app.get('/api/search', async (req, res) => {
  const { q } = req.query;
  
  if (!q) {
    return res.status(400).json({ error: 'O parâmetro de busca "q" é obrigatório.' });
  }
  
  try {
    console.log(`[API] Buscando produto: "${q}"...`);
    const results = await comparePrices(q);
    
    // Adicionar o menor preço ao histórico
    const historyData = JSON.parse(fs.readFileSync(historyFilePath, 'utf-8'));
    
    const standardName = standardizeProductName(q);
    const today = new Date().toISOString().split('T')[0]; // Formato YYYY-MM-DD
    
    const newHistoryEntry = {
      produto: standardName,
      preco: results.menorPreco.preco,
      loja: results.menorPreco.loja,
      data: today
    };
    
    // Evitar duplicar a mesma entrada no mesmo dia para o mesmo produto (atualiza a existente se pesquisar de novo)
    const existingIndex = historyData.findIndex(
      entry => entry.produto === standardName && entry.data === today
    );
    
    if (existingIndex !== -1) {
      // Se já existir no dia, atualiza com a busca mais recente
      historyData[existingIndex] = newHistoryEntry;
    } else {
      historyData.push(newHistoryEntry);
    }
    
    fs.writeFileSync(historyFilePath, JSON.stringify(historyData, null, 2), 'utf-8');
    
    // Retorna os resultados e a confirmação de histórico
    res.json({
      ...results,
      historicoSalvo: newHistoryEntry
    });
  } catch (error) {
    console.error('[API Error]', error);
    res.status(500).json({ error: 'Erro ao processar comparação de preços.' });
  }
});

// Endpoint 2: Obter histórico completo para renderizar os gráficos
app.get('/api/history', (req, res) => {
  try {
    const historyData = JSON.parse(fs.readFileSync(historyFilePath, 'utf-8'));
    res.json(historyData);
  } catch (error) {
    console.error('[API Error]', error);
    res.status(500).json({ error: 'Erro ao carregar histórico.' });
  }
});

// Endpoint 3: Limpar histórico completo
app.delete('/api/history', (req, res) => {
  try {
    fs.writeFileSync(historyFilePath, JSON.stringify([], null, 2), 'utf-8');
    res.json({ message: 'Histórico limpo com sucesso.' });
  } catch (error) {
    console.error('[API Error]', error);
    res.status(500).json({ error: 'Erro ao limpar histórico.' });
  }
});

// Seeding inicial de dados históricos para simular um histórico realista e bonito de 7 dias
// Isso preenche o gráfico logo no primeiro boot para que não fique vazio e sem graça!
function seedInitialHistory() {
  const historyData = JSON.parse(fs.readFileSync(historyFilePath, 'utf-8'));
  
  if (historyData.length === 0) {
    console.log('[API] Populando histórico inicial para gráficos ricos...');
    
    const seededData = [];
    const products = [
      { name: 'iPhone 16 256GB', base: 7399, store: 'Mercado Livre' },
      { name: 'Alexa Echo Dot', base: 349, store: 'Magazine Luiza' },
      { name: 'PlayStation 5', base: 3799, store: 'Mercado Livre' }
    ];
    
    // Gerar dados para os últimos 7 dias (excluindo hoje)
    for (let i = 7; i > 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];
      
      products.forEach(p => {
        // Pequena variação para dar sensação de flutuação real
        const variation = 1 + (Math.sin(i + p.base) * 0.04);
        const preco = Math.round(p.base * variation * 100) / 100;
        
        seededData.push({
          produto: p.name,
          preco,
          loja: i % 2 === 0 ? 'Mercado Livre' : 'Magazine Luiza',
          data: dateStr
        });
      });
    }
    
    fs.writeFileSync(historyFilePath, JSON.stringify(seededData, null, 2), 'utf-8');
    console.log('[API] Histórico populado com sucesso.');
  }
}

seedInitialHistory();

app.listen(PORT, () => {
  console.log(`[API Server] Rodando com sucesso na porta ${PORT}`);
});
