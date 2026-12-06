FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY src ./src

LABEL \
  io.hass.name="Lodgify Laundry" \
  io.hass.description="Avis automatique à la blanchisserie à chaque départ Lodgify" \
  io.hass.type="addon"

CMD ["node", "src/main.js"]
