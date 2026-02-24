# Database Outage Runbook

## Incident: PostgreSQL Database Unavailable

### Severity: Critical
### Response Time: Immediate
### Escalation: DBA Team + Platform Engineering

## Symptoms
- Backend services failing with connection errors
- Increased 500 errors in API responses
- Grafana dashboards showing database down
- Alert: "DatabaseConnectionsLow" or "ServiceDown" for PostgreSQL

## Immediate Actions (First 5 minutes)

### 1. Verify the outage
```bash
# Check PostgreSQL pod status
kubectl get pods -n shopmicro -l app=postgres

# Check PostgreSQL logs
kubectl logs -n shopmicro -l app=postgres --tail=100

# Check if database is responding
kubectl exec -n shopmicro -it postgres-0 -- pg_isready -U postgres