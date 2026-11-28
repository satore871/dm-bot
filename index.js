require('dotenv').config();
const fs = require('fs');
const path = require('path');
const http = require('http');
const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
  AuditLogEvent,
  Events,
} = require('discord.js');

// ================== الإعدادات ==================
const CONFIG = {
  SERVER_NAME: 'VANTA',
  COLOR: 0x8e44ff, // لون الشريط الجانبي (بنفسجي)

  // الصور: ضع الملفات في نفس مجلد index.js بهذه الأسماء
  BANNER_FILE: 'banner.png', // الصورة الكبيرة
  LOGO_FILE: 'logo.png',     // الشعار الصغير

  // روابط الأزرار (انسخ الرابط: كليك يمين على القناة ← Copy Link)
  VERIFY_URL: 'https://discord.com/channels/GUILD_ID/VERIFY_CHANNEL_ID',
  RULES_URL: 'https://discord.com/channels/GUILD_ID/RULES_CHANNEL_ID',
  SERVER_URL: 'https://discord.gg/INVITE_CODE',

  // قناة اللوق (تُقرأ من Environment)
  LOG_CHANNEL_ID: process.env.LOG_CHANNEL_ID,
};
// ===============================================

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.once(Events.ClientReady, (c) => {
  console.log(`✅ البوت شغال: ${c.user.tag}`);
});

function buildWelcome(member) {
  const files = [];
  const bannerPath = path.join(__dirname, CONFIG.BANNER_FILE);
  const logoPath = path.join(__dirname, CONFIG.LOGO_FILE);

  const embed = new EmbedBuilder()
    .setColor(CONFIG.COLOR)
    .setAuthor({ name: `${CONFIG.SERVER_NAME} • Welcome` })
    .setTitle(`✨ Welcome to ${CONFIG.SERVER_NAME}`)
    .setDescription(
      [
        `Hey ${member}, glad to have you here! 👋`,
        `You are member **#${member.guild.memberCount}** of **${CONFIG.SERVER_NAME}**.`,
        '',
        '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬',
        '',
        '🛡️ **VERIFICATION**',
        '> Complete the verification process to access the server and unlock all channels.',
        '',
        '🎙️ **VERIFICATION VOICE**',
        '> Join one of the Verification Voice channels and our **Verification Team** will assist you.',
        '',
        '📜 **RULES**',
        '> Please read the server rules and follow the community guidelines.',
        '',
        '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬',
        '',
        `🌌 **Your journey starts here.**`,
        `Welcome to ${CONFIG.SERVER_NAME}.`,
      ].join('\n')
    )
    .setFooter({
      text: `${CONFIG.SERVER_NAME} • Member #${member.guild.memberCount}`,
    })
    .setTimestamp();

  if (fs.existsSync(bannerPath)) {
    files.push(new AttachmentBuilder(bannerPath, { name: CONFIG.BANNER_FILE }));
    embed.setImage(`attachment://${CONFIG.BANNER_FILE}`);
  }
  if (fs.existsSync(logoPath)) {
    files.push(new AttachmentBuilder(logoPath, { name: CONFIG.LOGO_FILE }));
    embed.setThumbnail(`attachment://${CONFIG.LOGO_FILE}`);
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('VERIFY')
      .setEmoji('🛡️')
      .setStyle(ButtonStyle.Link)
      .setURL(CONFIG.VERIFY_URL),
    new ButtonBuilder()
      .setLabel('RULES')
      .setEmoji('📜')
      .setStyle(ButtonStyle.Link)
      .setURL(CONFIG.RULES_URL),
    new ButtonBuilder()
      .setLabel('SERVER')
      .setEmoji('🔗')
      .setStyle(ButtonStyle.Link)
      .setURL(CONFIG.SERVER_URL)
  );

  return { embeds: [embed], components: [row], files };
}

// عند دخول عضو جديد
client.on(Events.GuildMemberAdd, async (member) => {
  if (member.user.bot) return;
  try {
    await member.send(buildWelcome(member));
  } catch (err) {
    console.log(`❌ ما قدرت أرسل خاص لـ ${member.user.tag}`);
  }
});

// للتجربة: اكتب !test في أي قناة وسيرسل لك الترحيب في الخاص
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;
  if (message.content.trim() !== '!test') return;
  try {
    await message.author.send(buildWelcome(message.member));
    await message.react('✅');
  } catch (err) {
    await message.reply('❌ خاصك مقفل.');
  }
});

// ============ لوق طرد الفويس ============
const lastDisconnect = new Map(); // guildId -> { id, count }

client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  // لازم يكون العضو خرج من الفويس (مو انتقل لروم ثاني)
  if (!oldState.channelId || newState.channelId) return;
  const guild = oldState.guild;
  const member = oldState.member;
  if (!member || member.user.bot) return;

  // نعطي الديسكورد وقتاً ليسجل الحدث في الاوديت لوق
  await new Promise((r) => setTimeout(r, 1500));

  try {
    const logs = await guild.fetchAuditLogs({
      type: AuditLogEvent.MemberDisconnect,
      limit: 1,
    });
    const entry = logs.entries.first();
    if (!entry) return;

    const count = entry.extra?.count ?? 1;
    const prev = lastDisconnect.get(guild.id);
    const isFresh = Date.now() - entry.createdTimestamp < 6000;
    const isNew = prev
      ? entry.id !== prev.id || count > prev.count
      : isFresh;

    lastDisconnect.set(guild.id, { id: entry.id, count });
    if (!isNew) return;

    const executor = entry.executor;
    if (!executor || executor.id === member.id) return;

    const logChannel = guild.channels.cache.get(CONFIG.LOG_CHANNEL_ID);
    if (!logChannel) return console.log('❌ قناة اللوق غير موجودة');

    const embed = new EmbedBuilder()
      .setColor(0xe74c3c)
      .setTitle('🔇 Voice Disconnect')
      .addFields(
        { name: '👤 العضو اللي انطرد', value: `${member} (\`${member.user.tag}\`)`, inline: true },
        { name: '🛡️ اللي طرده', value: `${executor} (\`${executor.tag}\`)`, inline: true },
        { name: '🎙️ الروم', value: `${oldState.channel}`, inline: true }
      )
      .setThumbnail(member.user.displayAvatarURL())
      .setFooter({ text: `${CONFIG.SERVER_NAME} • Logs` })
      .setTimestamp();

    await logChannel.send({ embeds: [embed] });
  } catch (err) {
    console.log('❌ خطأ في لوق الفويس:', err.message);
  }
});

// سيرفر صغير عشان Render ما يوقف الخدمة (يحتاج منفذ مفتوح)
http
  .createServer((req, res) => res.end('Bot is running'))
  .listen(process.env.PORT || 3000, () =>
    console.log('🌐 HTTP server جاهز')
  );

// فحص التوكن (ما يطبع التوكن نفسه)
const token = (process.env.TOKEN || '').trim().replace(/^["']|["']$/g, '');
if (!token) {
  console.log('❌ المتغير TOKEN غير موجود في Environment');
} else {
  console.log(`🔑 طول التوكن: ${token.length} (الطبيعي حوالي 70-75)`);
  client.login(token).catch((err) => {
    console.log('❌ فشل تسجيل الدخول:', err.code || err.message);
  });
}