import os
import json
import time
from datetime import datetime, timedelta
import math
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from scraper import compare_prices

app = Flask(__name__, static_folder='static', static_url_path='')
CORS(app)

CRAWL_PRODUCTS = ['iPhone 16 256GB', 'Alexa Echo Dot', 'PlayStation 5']

HISTORY_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'history.json')

# Garantir existência do arquivo de histórico
if not os.path.exists(HISTORY_FILE) or os.path.getsize(HISTORY_FILE) == 0:
    with open(HISTORY_FILE, 'w', encoding='utf-8') as f:
        json.dump([], f, indent=2, ensure_ascii=False)

def standardize_product_name(query):
    q = query.lower().strip()
    if 'play' in q or 'ps5' in q or 'playstation' in q:
        return 'PlayStation 5'
    if 'iphone 16' in q:
        return 'iPhone 16 256GB'
    if 'alexa' in q or 'echo' in q:
        return 'Alexa Echo Dot'
    # Capitalização padrão por palavra
    return ' '.join(word.capitalize() for word in query.split())

def read_history():
    try:
        with open(HISTORY_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return []

def write_history(data):
    with open(HISTORY_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

# Seed inicial para os gráficos ficarem repletos de dados bonitos logo no primeiro acesso
def seed_initial_history():
    history_data = read_history()
    if len(history_data) == 0:
        print("[API] Populando histórico inicial para gráficos ricos...")
        seeded_data = []
        
        products = [
            {'name': 'iPhone 16 256GB', 'base': 7399.00, 'store': 'Mercado Livre'},
            {'name': 'Alexa Echo Dot', 'base': 349.00, 'store': 'Magazine Luiza'},
            {'name': 'PlayStation 5', 'base': 3799.00, 'store': 'Mercado Livre'}
        ]
        
        # Gerar dados para os últimos 7 dias (excluindo hoje)
        for i in range(7, 0, -1):
            date = datetime.now() - timedelta(days=i)
            date_str = date.strftime('%Y-%m-%d')
            
            for p in products:
                # Variação oscilante suave
                variation = 1 + (math.sin(i + p['base']) * 0.04)
                price = round(p['base'] * variation, 2)
                
                seeded_data.append({
                    'produto': p['name'],
                    'preco': price,
                    'loja': 'Mercado Livre' if i % 2 == 0 else 'Magazine Luiza',
                    'data': date_str
                })
                
        write_history(seeded_data)
        print("[API] Seeding concluído.")

# Rota padrão para servir o Frontend
@app.route('/')
def index():
    return app.send_static_file('index.html')

# Endpoint 1: Buscar e comparar
@app.route('/api/search', methods=['GET'])
def search_and_compare():
    query = request.args.get('q')
    if not query:
        return jsonify({'error': 'Parâmetro de busca "q" é obrigatório.'}), 400
        
    try:
        print(f"[API] Pesquisando por '{query}'...")
        results = compare_prices(query)
        
        # Atualizar ou adicionar ao histórico
        history_data = read_history()
        standard_name = standardize_product_name(query)
        today_str = datetime.now().strftime('%Y-%m-%d')
        
        new_entry = {
            'produto': standard_name,
            'preco': results['menorPreco']['preco'],
            'loja': results['menorPreco']['loja'],
            'data': today_str
        }
        
        # Evitar duplicar no mesmo dia (atualiza a busca)
        existing_idx = -1
        for idx, entry in enumerate(history_data):
            if entry['produto'] == standard_name and entry['data'] == today_str:
                existing_idx = idx
                break
                
        if existing_idx != -1:
            history_data[existing_idx] = new_entry
        else:
            history_data.append(new_entry)
            
        write_history(history_data)
        
        results['historicoSalvo'] = new_entry
        return jsonify(results)
    except Exception as e:
        print(f"[API Error] {str(e)}")
        return jsonify({'error': 'Falha ao processar comparação de preços.'}), 500

# Endpoint 2: Obter histórico
@app.route('/api/history', methods=['GET'])
def get_history():
    return jsonify(read_history())

# Endpoint 3: Limpar histórico
@app.route('/api/history', methods=['DELETE'])
def delete_history():
    try:
        write_history([])
        return jsonify({'message': 'Histórico redefinido com sucesso.'})
    except Exception as e:
        return jsonify({'error': f'Falha ao redefinir histórico: {str(e)}'}), 500

# Endpoint 4: Executar Crawler em Lote para Todos os Produtos
@app.route('/api/crawl-all', methods=['POST', 'GET'])
def crawl_all_products():
    try:
        print("[API] Iniciando execução em lote do crawler para todos os produtos...")
        crawled_results = []
        
        # Obter histórico existente
        history_data = read_history()
        today_str = datetime.now().strftime('%Y-%m-%d')
        
        for product in CRAWL_PRODUCTS:
            print(f"[API Crawler] Escaneando '{product}'...")
            results = compare_prices(product)
            
            standard_name = standardize_product_name(product)
            new_entry = {
                'produto': standard_name,
                'preco': results['menorPreco']['preco'],
                'loja': results['menorPreco']['loja'],
                'data': today_str
            }
            
            # Evitar duplicações para o dia de hoje
            existing_idx = -1
            for idx, entry in enumerate(history_data):
                if entry['produto'] == standard_name and entry['data'] == today_str:
                    existing_idx = idx
                    break
                    
            if existing_idx != -1:
                history_data[existing_idx] = new_entry
            else:
                history_data.append(new_entry)
                
            crawled_results.append({
                'produto': standard_name,
                'mercadoLivre': results['mercadoLivre'],
                'magalu': results['magalu'],
                'menorPreco': results['menorPreco']
            })
            
            # Pequeno delay entre requisições para evitar concorrência e simular varredura real
            time.sleep(0.5)
            
        write_history(history_data)
        
        return jsonify({
            'message': 'Crawler executado com sucesso para todos os produtos.',
            'results': crawled_results
        })
    except Exception as e:
        print(f"[API Crawler Error] {str(e)}")
        return jsonify({'error': f'Falha ao rodar o crawler completo: {str(e)}'}), 500

if __name__ == '__main__':
    seed_initial_history()
    # Iniciar o servidor na porta 5000
    app.run(host='0.0.0.0', port=5000, debug=True)
