# Pinned, so a build never brings in another version by itself. To update: pull
# nginxinc/nginx-unprivileged:stable-alpine and put its new digest here.
FROM nginxinc/nginx-unprivileged@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03
COPY gateway.conf /etc/nginx/nginx.conf
ENTRYPOINT ["nginx", "-g", "daemon off;"]
