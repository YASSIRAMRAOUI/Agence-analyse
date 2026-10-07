#!/usr/bin/env bash
# Prints the Kubernetes resources of the app. Expects NAMESPACE, IMAGE, DOMAIN,
# ISSUER (cert-manager ClusterIssuer) and TRAEFIK_API (Traefik CRD version).
set -euo pipefail
cat <<EOF
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: postgres-data
  namespace: ${NAMESPACE}
spec:
  accessModes: [ReadWriteOnce]
  resources:
    requests:
      storage: 5Gi
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: postgres
  namespace: ${NAMESPACE}
spec:
  replicas: 1
  strategy:
    type: Recreate
  selector:
    matchLabels: { app: postgres }
  template:
    metadata:
      labels: { app: postgres }
    spec:
      containers:
        - name: postgres
          image: postgres:17-alpine
          env:
            - { name: POSTGRES_USER, value: agenc }
            - { name: POSTGRES_DB, value: agenc }
            - { name: PGDATA, value: /var/lib/postgresql/data/pgdata }
            - name: POSTGRES_PASSWORD
              valueFrom:
                secretKeyRef: { name: agence-secrets, key: postgres-password }
          ports:
            - containerPort: 5432
          readinessProbe:
            exec:
              command: ["pg_isready", "-U", "agenc", "-d", "agenc"]
            periodSeconds: 5
          volumeMounts:
            - { name: data, mountPath: /var/lib/postgresql/data }
      volumes:
        - name: data
          persistentVolumeClaim: { claimName: postgres-data }
---
apiVersion: v1
kind: Service
metadata:
  name: postgres
  namespace: ${NAMESPACE}
spec:
  selector: { app: postgres }
  ports:
    - port: 5432
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: app
  namespace: ${NAMESPACE}
spec:
  replicas: 1
  selector:
    matchLabels: { app: agence-analyse }
  template:
    metadata:
      labels: { app: agence-analyse }
    spec:
      containers:
        - name: app
          image: ${IMAGE}
          imagePullPolicy: Never
          env:
            - { name: APP_TIME_ZONE, value: Africa/Casablanca }
            - name: DATABASE_URL
              valueFrom:
                secretKeyRef: { name: agence-secrets, key: database-url }
          ports:
            - containerPort: 3000
          readinessProbe:
            tcpSocket: { port: 3000 }
            periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: app
  namespace: ${NAMESPACE}
spec:
  selector: { app: agence-analyse }
  ports:
    - port: 80
      targetPort: 3000
---
apiVersion: ${TRAEFIK_API}
kind: Middleware
metadata:
  name: basic-auth
  namespace: ${NAMESPACE}
spec:
  basicAuth:
    secret: basic-auth
---
apiVersion: ${TRAEFIK_API}
kind: Middleware
metadata:
  name: https-redirect
  namespace: ${NAMESPACE}
spec:
  redirectScheme:
    scheme: https
    permanent: true
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: app
  namespace: ${NAMESPACE}
  annotations:
    cert-manager.io/cluster-issuer: ${ISSUER}
    traefik.ingress.kubernetes.io/router.middlewares: ${NAMESPACE}-https-redirect@kubernetescrd,${NAMESPACE}-basic-auth@kubernetescrd
spec:
  ingressClassName: traefik
  tls:
    - hosts: [${DOMAIN}]
      secretName: app-tls
  rules:
    - host: ${DOMAIN}
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: app
                port: { number: 80 }
EOF
