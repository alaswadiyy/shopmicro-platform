import { useEffect, useState } from 'react';
import './App.css';

const API_BASE = import.meta.env.VITE_API_BASE || '/api';
const ML_BASE = import.meta.env.VITE_ML_BASE || '/ml';

function App() {
  const [products, setProducts] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState('all');

  useEffect(() => {
    fetchProducts();
    fetchRecommendations();
  }, []);

  const fetchProducts = async () => {
    try {
      const response = await fetch(`${API_BASE}/products`);
      if (!response.ok) throw new Error('Failed to fetch products');
      const data = await response.json();
      setProducts(data);
    } catch (err) {
      setError(err.message);
    }
  };

  const fetchRecommendations = async () => {
    try {
      const response = await fetch(`${ML_BASE}/recommendations/42`);
      if (!response.ok) throw new Error('Failed to fetch recommendations');
      const data = await response.json();
      setRecommendations(data.recommendations || []);
    } catch (err) {
      console.error('Recommendation error:', err);
    } finally {
      setLoading(false);
    }
  };

  const categories = ['all', ...new Set(products.map(p => p.category))];
  const filteredProducts = selectedCategory === 'all' 
    ? products 
    : products.filter(p => p.category === selectedCategory);

  if (loading) return <div className="loading">Loading ShopMicro...</div>;
  if (error) return <div className="error">Error: {error}</div>;

  return (
    <div className="app">
      <header>
        <h1>🛍️ ShopMicro</h1>
        <div className="status-badge">Production Ready</div>
      </header>

      <div className="content">
        <aside className="sidebar">
          <h3>Categories</h3>
          <ul>
            {categories.map(cat => (
              <li key={cat}>
                <button 
                  className={selectedCategory === cat ? 'active' : ''}
                  onClick={() => setSelectedCategory(cat)}
                >
                  {cat.charAt(0).toUpperCase() + cat.slice(1)}
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <main>
          <section className="products">
            <h2>Products ({filteredProducts.length})</h2>
            <div className="product-grid">
              {filteredProducts.map(product => (
                <div key={product.id} className="product-card">
                  <h3>{product.name}</h3>
                  <p className="price">${product.price.toFixed(2)}</p>
                  <p className="category">{product.category}</p>
                  <p className="stock">{product.stock} in stock</p>
                  <button className="add-to-cart">Add to Cart</button>
                </div>
              ))}
            </div>
          </section>

          <section className="recommendations">
            <h2>Recommended for You</h2>
            <div className="rec-list">
              {recommendations.map((item, index) => (
                <div key={index} className="rec-item">
                  <span className="rec-name">{item.name}</span>
                  <span className="rec-price">${item.price.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

export default App;