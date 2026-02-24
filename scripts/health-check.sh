#!/bin/bash

# ShopMicro Health Check Utility
set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

NAMESPACE="shopmicro"
ENVIRONMENT=${1:-"dev"}

echo -e "${YELLOW}=== ShopMicro Health Check - Environment: $ENVIRONMENT ===${NC}\n"

# Check Kubernetes cluster
echo -e "${YELLOW}Checking Kubernetes cluster...${NC}"
if kubectl cluster-info &>/dev/null; then
    echo -e "${GREEN}✓ Kubernetes cluster is reachable${NC}"
else
    echo -e "${RED}✗ Cannot connect to Kubernetes cluster${NC}"
    exit 1
fi

# Check namespace
echo -e "\n${YELLOW}Checking namespace...${NC}"
if kubectl get namespace $NAMESPACE &>/dev/null; then
    echo -e "${GREEN}✓ Namespace $NAMESPACE exists${NC}"
else
    echo -e "${RED}✗ Namespace $NAMESPACE not found${NC}"
fi

# Check deployments
echo -e "\n${YELLOW}Checking deployments...${NC}"
deployments=("backend" "ml-service" "frontend" "redis" "postgres")
for deploy in "${deployments[@]}"; do
    if kubectl get deployment $deploy -n $NAMESPACE &>/dev/null; then
        ready=$(kubectl get deployment $deploy -n $NAMESPACE -o jsonpath='{.status.readyReplicas}')
        desired=$(kubectl get deployment $deploy -n $NAMESPACE -o jsonpath='{.spec.replicas}')
        if [ "$ready" == "$desired" ]; then
            echo -e "${GREEN}✓ $deploy: $ready/$desired ready${NC}"
        else
            echo -e "${RED}✗ $deploy: $ready/$desired ready${NC}"
        fi
    else
        echo -e "${RED}✗ $deploy not found${NC}"
    fi
done

# Check services
echo -e "\n${YELLOW}Checking services...${NC}"
services=("backend-service" "ml-service" "frontend-service" "redis-service" "postgres-service")
for svc in "${services[@]}"; do
    if kubectl get service $svc -n $NAMESPACE &>/dev/null; then
        echo -e "${GREEN}✓ Service $svc exists${NC}"
    else
        echo -e "${RED}✗ Service $svc not found${NC}"
    fi
done

# Check pods status
echo -e "\n${YELLOW}Checking pod status...${NC}"
pods=$(kubectl get pods -n $NAMESPACE --no-headers)
while IFS= read -r pod; do
    name=$(echo $pod | awk '{print $1}')
    status=$(echo $pod | awk '{print $3}')
    restart=$(echo $pod | awk '{print $4}')
    
    if [ "$status" == "Running" ] || [ "$status" == "Completed" ]; then
        echo -e "${GREEN}✓ $name: $status (restarts: $restart)${NC}"
    else
        echo -e "${RED}✗ $name: $status (restarts: $restart)${NC}"
    fi
done <<< "$pods"

# Check endpoints
echo -e "\n${YELLOW}Checking application endpoints...${NC}"

# Port-forward for testing
kubectl port-forward -n $NAMESPACE service/backend-service 8080:8080 &>/dev/null &
PF_PID=$!
sleep 2

# Test backend
if curl -s http://localhost:8080/health | grep -q "healthy"; then
    echo -e "${GREEN}✓ Backend health check passed${NC}"
else
    echo -e "${RED}✗ Backend health check failed${NC}"
fi

# Test ML service
kubectl port-forward -n $NAMESPACE service/ml-service 5000:5000 &>/dev/null &
PF2_PID=$!
sleep 2

if curl -s http://localhost:5000/health | grep -q "ok"; then
    echo -e "${GREEN}✓ ML service health check passed${NC}"
else
    echo -e "${RED}✗ ML service health check failed${NC}"
fi

# Cleanup port forwards
kill $PF_PID $PF2_PID 2>/dev/null

# Check database connectivity
echo -e "\n${YELLOW}Checking database connectivity...${NC}"
DB_POD=$(kubectl get pod -n $NAMESPACE -l app=postgres -o jsonpath='{.items[0].metadata.name}')
if kubectl exec -n $NAMESPACE $DB_POD -- pg_isready -U postgres &>/dev/null; then
    echo -e "${GREEN}✓ PostgreSQL is ready${NC}"
else
    echo -e "${RED}✗ PostgreSQL connection failed${NC}"
fi

# Check Redis
REDIS_POD=$(kubectl get pod -n $NAMESPACE -l app=redis -o jsonpath='{.items[0].metadata.name}')
if kubectl exec -n $NAMESPACE $REDIS_POD -- redis-cli ping | grep -q "PONG"; then
    echo -e "${GREEN}✓ Redis is ready${NC}"
else
    echo -e "${RED}✗ Redis connection failed${NC}"
fi

# Check resource usage
echo -e "\n${YELLOW}Resource usage summary:${NC}"
kubectl top pods -n $NAMESPACE --no-headers 2>/dev/null || echo "Metrics not available"

# Final summary
echo -e "\n${YELLOW}=== Health Check Summary ===${NC}"
total_pods=$(kubectl get pods -n $NAMESPACE --no-headers | wc -l)
running_pods=$(kubectl get pods -n $NAMESPACE --field-selector=status.phase=Running --no-headers | wc -l)
echo -e "Total Pods: $total_pods"
echo -e "Running Pods: $running_pods"
echo -e "Health Status: $([ $running_pods -eq $total_pods ] && echo "${GREEN}HEALTHY${NC}" || echo "${RED}UNHEALTHY${NC}")"

# Generate report
REPORT_FILE="health-report-$(date +%Y%m%d-%H%M%S).json"
cat > $REPORT_FILE <<EOF
{
  "timestamp": "$(date -Iseconds)",
  "environment": "$ENVIRONMENT",
  "cluster": "reachable",
  "namespace": "$NAMESPACE",
  "deployments": $(kubectl get deployments -n $NAMESPACE -o json),
  "services": $(kubectl get services -n $NAMESPACE -o json),
  "pods": $(kubectl get pods -n $NAMESPACE -o json)
}
EOF

echo -e "\n${GREEN}Health report saved to: $REPORT_FILE${NC}"