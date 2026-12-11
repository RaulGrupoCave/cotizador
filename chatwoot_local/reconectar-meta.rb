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
AgentBotInbox.where(inbox_id: inbox.id).destroy_all
AgentBotInbox.create!(inbox: inbox, agent_bot: AgentBot.find_by!(name: 'Cotizador'), account_id: inbox.account_id)
puts "BOT EN LA BANDEJA: #{inbox.reload.agent_bot&.name}"
v = JSON.parse(Net::HTTP.get(URI("https://graph.facebook.com/v23.0/#{cfg['phone_number_id']}?fields=webhook_configuration&access_token=#{cfg['api_key']}")))
puts "WEBHOOK DEL NUMERO: #{v.dig('webhook_configuration', 'phone_number')}"