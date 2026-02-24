from flask import Flask, jsonify, request, Response
import random
import time
import logging
import os
from datetime import datetime
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST
import random

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)

# Prometheus metrics
REQUESTS = Counter('ml_requests_total', 'Total ML service requests', ['endpoint'])
RECOMMENDATION_LATENCY = Histogram('ml_recommendation_duration_seconds', 'Recommendation generation time')
PREDICTION_ERRORS = Counter('ml_prediction_errors_total', 'Total prediction errors')

@app.before_request
def before_request():
    request.start_time = time.time()

@app.after_request
def after_request(response):
    if hasattr(request, 'start_time'):
        duration = time.time() - request.start_time
        REQUESTS.labels(endpoint=request.endpoint or 'unknown').inc()
    return response

@app.route('/health')
def health():
    return jsonify({
        "status": "ok",
        "service": "ml-service",
        "timestamp": datetime.now().isoformat(),
        "version": "2.0.0"
    })

@app.route('/recommendations/<int:user_id>')
@RECOMMENDATION_LATENCY.time()
def recommendations(user_id):
    try:
        # Simulate ML model inference time
        time.sleep(random.uniform(0.1, 0.3))
        
        catalog = [
            {"id": 1, "name": "Mechanical Keyboard", "category": "peripherals", "price": 79.99},
            {"id": 2, "name": "4K Monitor", "category": "displays", "price": 299.99},
            {"id": 3, "name": "Gaming Mouse", "category": "peripherals", "price": 49.99},
            {"id": 4, "name": "USB-C Hub", "category": "accessories", "price": 39.99},
            {"id": 5, "name": "Noise Cancelling Headphones", "category": "audio", "price": 199.99},
            {"id": 6, "name": "Laptop Stand", "category": "accessories", "price": 34.99},
            {"id": 7, "name": "Webcam 4K", "category": "peripherals", "price": 89.99},
            {"id": 8, "name": "Wireless Charger", "category": "accessories", "price": 29.99}
        ]
        
        # Deterministic but varied recommendations based on user_id
        random.seed(user_id)
        num_recommendations = 5
        recommended_items = random.sample(catalog, min(num_recommendations, len(catalog)))
        
        # Add personalization based on user segment
        user_segment = user_id % 3
        if user_segment == 0:  # budget users
            recommended_items.sort(key=lambda x: x['price'])
        elif user_segment == 1:  # premium users
            recommended_items.sort(key=lambda x: x['price'], reverse=True)
        # segment 2 gets mixed recommendations
        
        return jsonify({
            "user_id": user_id,
            "user_segment": user_segment,
            "recommendations": recommended_items,
            "timestamp": datetime.now().isoformat()
        })
    except Exception as e:
        PREDICTION_ERRORS.inc()
        logger.error(f"Error generating recommendations: {e}")
        return jsonify({"error": "recommendation_failed"}), 500

@app.route('/predict/<int:product_id>')
def predict(product_id):
    try:
        # Simulate ML prediction
        time.sleep(random.uniform(0.05, 0.15))
        
        # Generate random-like but deterministic prediction
        random.seed(product_id)
        popularity_score = random.uniform(0, 1)
        predicted_demand = random.randint(100, 1000)
        
        return jsonify({
            "product_id": product_id,
            "popularity_score": popularity_score,
            "predicted_demand": predicted_demand,
            "confidence": random.uniform(0.7, 0.95)
        })
    except Exception as e:
        PREDICTION_ERRORS.inc()
        logger.error(f"Error making prediction: {e}")
        return jsonify({"error": "prediction_failed"}), 500

@app.route('/metrics')
def metrics():
    return Response(generate_latest(), mimetype=CONTENT_TYPE_LATEST)

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000)