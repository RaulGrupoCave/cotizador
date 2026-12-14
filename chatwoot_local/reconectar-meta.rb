require 'net/http'
c = Channel::Whatsapp.find_by!(phone_number: '+15551584194')
cfg = c.provider_config
cb = "#{ENV['FRONTEND_URL']}/webhooks/whatsapp/#{c.phone_number}"
uri = URI("https://graph.facebook.com/v23.0/#{cfg['phone_number_id']}")
req = Net::HTTP::Post.new(uri, 'Authorization' => "Bearer #{cfg['api_key']}", 'Content-Type' => 'application/json')
req.body = { webhook_configuration: { override_callback_uri: cb, verify_token: cfg['webhook_verify_token'] } }.to_json
res = Net::HTTP.start(uri.host, 443, use_ssl: true, read_timeout: 60) { |h| h.request(req) }
puts "META #{res.code} #{res.body}"
inbox = c.inbox
# El bot de la bandeja no se toca: se queda el que ya estaba (Cotizador o Soporte).
puts "BOT EN LA BANDEJA: #{inbox.agent_bot&.name || 'NINGUNO (asignarlo en Chatwoot)'}"
v = JSON.parse(Net::HTTP.get(URI("https://graph.facebook.com/v23.0/#{cfg['phone_number_id']}?fields=webhook_configuration&access_token=#{cfg['api_key']}")))
puts "WEBHOOK DEL NUMERO: #{v.dig('webhook_configuration', 'phone_number')}"