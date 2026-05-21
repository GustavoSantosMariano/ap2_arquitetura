// SmartRadar - Frontend Logic
let historyChartInstance = null;
let currentActiveProductTab = null;
let allHistoryData = [];

document.addEventListener('DOMContentLoaded', () => {
    // Inicializar ícones do Lucide
    lucide.createIcons();
    
    // Configurar Handlers
    initFormSearch();
    initQuickSearch();
    initClearHistory();
    initBatchCrawler();
    
    // Carregar histórico inicial para exibir gráficos de imediato
    loadHistoryData(true);
});

// ==========================================================================
// Busca e Comparação
// ==========================================================================

function initFormSearch() {
    const form = document.getElementById('search-form');
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('search-input');
        const query = input.value.trim();
        if (query) {
            performSearch(query);
        }
    });
}

function initQuickSearch() {
    const buttons = document.querySelectorAll('.quick-search-btn');
    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            const query = btn.getAttribute('data-query');
            document.getElementById('search-input').value = query;
            performSearch(query);
        });
    });
}

// Execução da busca com animação rica do radar
async function performSearch(query) {
    const loader = document.getElementById('radar-loader');
    const results = document.getElementById('comparison-results');
    const searchBtn = document.getElementById('search-btn');
    const statusDot = document.querySelector('.status-dot');
    
    // Desabilitar e preparar estados
    searchBtn.disabled = true;
    loader.classList.remove('hidden');
    results.classList.add('hidden');
    statusDot.className = 'status-dot loading';
    
    // Animação de textos fictícios no radar para imersão (1.5 segundos de scanner)
    const steps = [
        { title: 'Iniciando varredura...', sub: 'Abrindo conexões HTTP' },
        { title: 'Conectando ao Mercado Livre...', sub: 'Analisando tags HTML de produtos' },
        { title: 'Buscando na Magazine Luiza...', sub: 'Ignorando proteções e CAPTCHAs' },
        { title: 'Analisando menor oferta...', sub: 'Executando algoritmos de comparação' },
        { title: 'Finalizando dados...', sub: 'Gravando histórico no banco' }
    ];
    
    for (let i = 0; i < steps.length; i++) {
        document.getElementById('loader-title').textContent = steps[i].title;
        document.getElementById('loader-subtitle').textContent = steps[i].sub;
        await new Promise(resolve => setTimeout(resolve, 350));
    }

    try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
        if (!response.ok) throw new Error('Erro na requisição');
        
        const data = await response.json();
        
        // Exibir resultados e atualizar UI
        renderResults(data);
        
        // Recarregar histórico de preços e selecionar a aba correspondente
        await loadHistoryData(false);
        selectTabByName(data.historicoSalvo.produto);
        
        results.classList.remove('hidden');
    } catch (error) {
        console.error('Erro ao buscar comparação:', error);
        alert('Erro ao conectar com o backend. Certifique-se de que o servidor Flask está rodando.');
    } finally {
        loader.classList.add('hidden');
        searchBtn.disabled = false;
        statusDot.className = 'status-dot online';
        window.scrollTo({
            top: results.offsetTop - 40,
            behavior: 'smooth'
        });
    }
}

// Renderização dos cards de produto na tela
function renderResults(data) {
    const ml = data.mercadoLivre;
    const magalu = data.magalu;
    const winner = data.menorPreco;
    
    // Mercado Livre Card
    document.getElementById('ml-title').textContent = ml.titulo;
    document.getElementById('ml-price').textContent = formatPrice(ml.preco);
    document.getElementById('ml-img').src = ml.imagem;
    document.getElementById('ml-link').href = ml.link;
    renderStatusBadge(document.getElementById('ml-status'), ml.status);
    
    // Magalu Card
    document.getElementById('magalu-title').textContent = magalu.titulo;
    document.getElementById('magalu-price').textContent = formatPrice(magalu.preco);
    document.getElementById('magalu-img').src = magalu.imagem;
    document.getElementById('magalu-link').href = magalu.link;
    renderStatusBadge(document.getElementById('magalu-status'), magalu.status);
    
    // Winner Card (Destaque do Menor)
    document.getElementById('winner-title').textContent = winner.titulo;
    document.getElementById('winner-price').textContent = formatPrice(winner.preco);
    document.getElementById('winner-store').textContent = winner.loja;
    document.getElementById('winner-link').href = winner.link;
    
    // Calcular a diferença/economia
    const diff = Math.abs(ml.preco - magalu.preco);
    const savingsPercent = Math.round((diff / Math.max(ml.preco, magalu.preco)) * 100);
    
    const savingsEl = document.getElementById('winner-savings');
    if (diff > 0) {
        savingsEl.textContent = `Economia de R$ ${formatPrice(diff)} (${savingsPercent}%)`;
    } else {
        savingsEl.textContent = 'Menor Preço Empatado';
    }
    
    // Re-renderizar ícones inseridos no HTML dinâmico
    lucide.createIcons();
}

function renderStatusBadge(el, status) {
    el.textContent = status;
    if (status.includes('Simulado')) {
        el.className = 'data-status-badge simulated-badge';
    } else {
        el.className = 'data-status-badge real-badge';
    }
}

// Helper de formatação de preço
function formatPrice(val) {
    return parseFloat(val).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ==========================================================================
// Histórico e Gráficos de Variação (Chart.js)
// ==========================================================================

async function loadHistoryData(initialBoot = false) {
    try {
        const response = await fetch('/api/history');
        if (!response.ok) throw new Error('Erro ao carregar histórico');
        
        allHistoryData = await response.json();
        
        // Agrupar dados por produto para gerar abas
        const grouped = groupByProduct(allHistoryData);
        renderProductTabs(grouped);
        
        const productsKeys = Object.keys(grouped);
        if (productsKeys.length > 0) {
            // Se for inicial ou não houver tab selecionada, seleciona a primeira aba
            if (initialBoot || !currentActiveProductTab || !productsKeys.includes(currentActiveProductTab)) {
                selectTab(productsKeys[0], grouped[productsKeys[0]]);
            } else {
                // Atualiza o gráfico atual
                selectTab(currentActiveProductTab, grouped[currentActiveProductTab]);
            }
            document.getElementById('chart-empty-state').classList.add('hidden');
            document.getElementById('price-history-chart').classList.remove('hidden');
        } else {
            // Histórico Vazio
            if (historyChartInstance) {
                historyChartInstance.destroy();
                historyChartInstance = null;
            }
            document.getElementById('chart-empty-state').classList.remove('hidden');
            document.getElementById('price-history-chart').classList.add('hidden');
        }
    } catch (error) {
        console.error('Erro ao carregar histórico:', error);
    }
}

function groupByProduct(data) {
    return data.reduce((acc, curr) => {
        const prod = curr.produto;
        if (!acc[prod]) acc[prod] = [];
        acc[prod].push(curr);
        return acc;
    }, {});
}

// Renderização das abas na tela
function renderProductTabs(grouped) {
    const tabsContainer = document.getElementById('product-tabs');
    tabsContainer.innerHTML = '';
    
    Object.keys(grouped).forEach(prodName => {
        const btn = document.createElement('button');
        btn.className = `tab-btn ${prodName === currentActiveProductTab ? 'active' : ''}`;
        btn.textContent = prodName;
        
        btn.addEventListener('click', () => {
            selectTab(prodName, grouped[prodName]);
        });
        
        tabsContainer.appendChild(btn);
    });
}

function selectTab(prodName, prodData) {
    currentActiveProductTab = prodName;
    
    // Atualizar classe ativa nos botões
    const buttons = document.querySelectorAll('.tab-btn');
    buttons.forEach(btn => {
        if (btn.textContent === prodName) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    
    // Ordenar dados por data para renderizar linha corretamente
    const sortedData = [...prodData].sort((a, b) => new Date(a.data) - new Date(b.data));
    
    // Preparar labels e dados para o Chart.js
    const labels = sortedData.map(entry => {
        // Formatar YYYY-MM-DD para DD/MM
        const parts = entry.data.split('-');
        if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
        return entry.data;
    });
    
    const prices = sortedData.map(entry => entry.preco);
    const stores = sortedData.map(entry => entry.loja);
    
    renderHistoryChart(labels, prices, stores);
}

function selectTabByName(name) {
    const grouped = groupByProduct(allHistoryData);
    if (grouped[name]) {
        selectTab(name, grouped[name]);
    }
}

// Renderização do gráfico de linhas utilizando Chart.js com cores neon e degradê
function renderHistoryChart(labels, prices, stores) {
    const ctx = document.getElementById('price-history-chart').getContext('2d');
    
    if (historyChartInstance) {
        historyChartInstance.destroy();
    }
    
    // Criar gradiente de preenchimento neon abaixo da linha do gráfico
    const gradient = ctx.createLinearGradient(0, 0, 0, 300);
    gradient.addColorStop(0, 'rgba(139, 92, 246, 0.35)');
    gradient.addColorStop(1, 'rgba(139, 92, 246, 0)');
    
    historyChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Menor Preço (R$)',
                data: prices,
                borderColor: '#8b5cf6',
                borderWidth: 3,
                backgroundColor: gradient,
                fill: true,
                tension: 0.35,
                pointBackgroundColor: '#a855f7',
                pointBorderColor: '#ffffff',
                pointBorderWidth: 2,
                pointRadius: 6,
                pointHoverRadius: 8,
                pointHoverBackgroundColor: '#10b981',
                pointHoverBorderColor: '#ffffff',
                pointHoverBorderWidth: 2,
                shadowColor: 'rgba(139, 92, 246, 0.5)',
                shadowBlur: 10
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: 'rgba(13, 19, 33, 0.95)',
                    titleFont: {
                        family: 'Outfit',
                        size: 13,
                        weight: '600'
                    },
                    bodyFont: {
                        family: 'Inter',
                        size: 12
                    },
                    padding: 12,
                    cornerRadius: 8,
                    borderColor: 'rgba(255, 255, 255, 0.08)',
                    borderWidth: 1,
                    displayColors: false,
                    callbacks: {
                        label: function(context) {
                            const val = context.parsed.y;
                            const idx = context.dataIndex;
                            const store = stores[idx];
                            return [
                                `Preço: R$ ${formatPrice(val)}`,
                                `Loja: ${store}`
                            ];
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.03)',
                        drawBorder: false
                    },
                    ticks: {
                        color: '#9ca3af',
                        font: {
                            family: 'Inter',
                            size: 11
                        }
                    }
                },
                y: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.03)',
                        drawBorder: false
                    },
                    ticks: {
                        color: '#9ca3af',
                        font: {
                            family: 'Inter',
                            size: 11
                        },
                        callback: function(value) {
                            return 'R$ ' + value.toLocaleString('pt-BR');
                        }
                    }
                }
            }
        }
    });
}

// Limpeza de histórico
function initClearHistory() {
    const btn = document.getElementById('clear-history-btn');
    btn.addEventListener('click', async () => {
        if (confirm('Tem certeza de que deseja limpar todo o histórico de preços?')) {
            try {
                const response = await fetch('/api/history', { method: 'DELETE' });
                if (!response.ok) throw new Error('Erro ao limpar histórico');
                
                allHistoryData = [];
                currentActiveProductTab = null;
                renderProductTabs({});
                
                if (historyChartInstance) {
                    historyChartInstance.destroy();
                    historyChartInstance = null;
                }
                
                document.getElementById('chart-empty-state').classList.remove('hidden');
                document.getElementById('price-history-chart').classList.add('hidden');
                
                alert('Histórico redefinido com sucesso!');
            } catch (error) {
                console.error(error);
                alert('Erro ao limpar histórico.');
            }
        }
    });
}

// ==========================================================================
// Crawler em Lote Geral (Sequencial Visual)
// ==========================================================================

function initBatchCrawler() {
    const btn = document.getElementById('crawl-all-btn');
    const modal = document.getElementById('crawler-modal');
    const closeBtn = document.getElementById('close-crawler-btn');
    const listContainer = document.getElementById('crawler-progress-list');
    const overallBar = document.getElementById('crawler-overall-bar');
    const percentText = document.getElementById('crawler-percent');
    
    // Lista de produtos padrão que o crawler varre
    const productsToCrawl = [
        'iPhone 16 256GB',
        'Alexa Echo Dot',
        'PlayStation 5'
    ];
    
    btn.addEventListener('click', async () => {
        // Preparar interface do modal
        modal.classList.remove('hidden');
        closeBtn.disabled = true;
        overallBar.style.width = '0%';
        percentText.textContent = '0%';
        
        // Renderizar linhas iniciais em estado "Aguardando"
        listContainer.innerHTML = '';
        productsToCrawl.forEach((prod, index) => {
            const row = document.createElement('div');
            row.className = 'crawler-progress-row';
            row.id = `crawler-row-${index}`;
            row.innerHTML = `
                <div class="crawler-prod-info">
                    <span class="crawler-status-indicator"></span>
                    <span class="crawler-prod-name">${prod}</span>
                </div>
                <div class="crawler-prod-status pending-text" id="crawler-status-${index}">
                    <i data-lucide="clock" style="width: 14px; height: 14px;"></i>
                    <span>Aguardando...</span>
                </div>
            `;
            listContainer.appendChild(row);
        });
        
        lucide.createIcons();
        
        // Iniciar chamada assíncrona da API no backend
        const apiPromise = fetch('/api/crawl-all', { method: 'POST' }).then(res => {
            if (!res.ok) throw new Error('Erro no lote');
            return res.json();
        });
        
        // Fazer a animação visual sequencial bater perfeitamente com a busca real do backend
        try {
            for (let i = 0; i < productsToCrawl.length; i++) {
                // 1. Ativar o produto atual (Varrendo)
                const currentRow = document.getElementById(`crawler-row-${i}`);
                const currentStatus = document.getElementById(`crawler-status-${i}`);
                
                currentRow.classList.add('active');
                currentStatus.className = 'crawler-prod-status loading-text';
                currentStatus.innerHTML = `
                    <i data-lucide="refresh-cw" class="icon-spin" style="width: 14px; height: 14px;"></i>
                    <span>Varrendo mercado...</span>
                `;
                lucide.createIcons();
                
                // Progresso percentual sobe proporcionalmente no início do passo
                const startPercent = Math.round((i / productsToCrawl.length) * 100);
                percentText.textContent = `${startPercent}%`;
                overallBar.style.width = `${startPercent}%`;
                
                // Esperar um tempo simulando a raspagem
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
            
            // Esperar o backend finalizar a resposta real caso ainda não tenha chegado
            const apiData = await apiPromise;
            
            // 2. Transicionar todos para concluídos mostrando os resultados reais obtidos!
            apiData.results.forEach((res, index) => {
                const currentRow = document.getElementById(`crawler-row-${index}`);
                const currentStatus = document.getElementById(`crawler-status-${index}`);
                
                currentRow.className = 'crawler-progress-row completed';
                currentStatus.className = 'crawler-prod-status success-text';
                
                const menor = res.menorPreco;
                currentStatus.innerHTML = `
                    <i data-lucide="check-circle" style="width: 14px; height: 14px;"></i>
                    <span>R$ ${formatPrice(menor.preco)} (${menor.loja})</span>
                `;
            });
            
            // Finalizar barra e porcentagem
            percentText.textContent = '100%';
            overallBar.style.width = '100%';
            
            // Habilitar fechamento e atualizar gráficos
            closeBtn.disabled = false;
            lucide.createIcons();
            
            // Recarregar histórico nos gráficos
            await loadHistoryData(false);
            
        } catch (err) {
            console.error('Erro na execução do crawler:', err);
            // Marcar todos como erro
            productsToCrawl.forEach((prod, index) => {
                const currentStatus = document.getElementById(`crawler-status-${index}`);
                if (currentStatus) {
                    currentStatus.className = 'crawler-prod-status text-danger';
                    currentStatus.innerHTML = `
                        <i data-lucide="alert-circle" style="width: 14px; height: 14px; color: var(--color-danger)"></i>
                        <span style="color: var(--color-danger)">Erro na busca</span>
                    `;
                }
            });
            percentText.textContent = 'Falha';
            overallBar.style.backgroundColor = 'var(--color-danger)';
            closeBtn.disabled = false;
            lucide.createIcons();
        }
    });
    
    // Configurar fechamento do modal
    closeBtn.addEventListener('click', () => {
        modal.classList.add('hidden');
    });
}
