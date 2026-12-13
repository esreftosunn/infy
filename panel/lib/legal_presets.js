// Hazır sözleşme şablonları (Hukuk › Sözleşmeler). Her çalışma alanına bir kez eklenir; kullanıcı silerse geri gelmez.
// Dayanaklar: 6098 sayılı TBK (eser/hizmet, cezai şart md. 179–182), 5846 sayılı FSEK (md. 21–25 mali haklar, md. 48 ve 52: yazılı ve hakları
// ayrı ayrı gösteren sözleşme), 4721 sayılı TMK md. 24 (görüntü/kişilik hakkı), 6502 sayılı TKHK md. 61 ve Ticari Reklam ve Haksız Ticari
// Uygulamalar Yönetmeliği md. 23/A (1 Ağustos 2026'dan itibaren etkileyici reklamlarında "Reklam"/"Tanıtım" ibaresi + reklam veren adı,
// ilk bakışta görünür, diğer etiketlerden önce), Reklam Kurulu Sosyal Medya Etkileyicileri Kılavuzu, 6698 sayılı KVKK, 193 sayılı GVK
// (md. 20/B sosyal içerik üreticiliği istisnası, md. 94 stopaj), 488 sayılı Damga Vergisi Kanunu, HMK md. 17 (yetki sözleşmesi yalnız
// tacirler arasında), TTK md. 5/A (ticari davalarda arabuluculuk dava şartı), 3095 sayılı Kanun md. 2 (ticari temerrüt faizi).
// {{alan}} yer tutucuları panel verisinden ya da sözleşme oluşturma formundan doldurulur.

export const LEGAL_PRESETS = [
  {
    key: 'infy_influencer_v1', party: 'influencer', name: 'Influencer İş Birliği Sözleşmesi (Infy temel)',
    body: `INFLUENCER İŞ BİRLİĞİ VE İÇERİK ÜRETİM SÖZLEŞMESİ

## MADDE 1 – TARAFLAR
1.1. {{ajans_unvani}} (“Ajans” ya da “Infy”). Adres: {{ajans_adresi}}. Vergi dairesi / no: {{ajans_vergi_dairesi}} / {{ajans_vergi_no}}. MERSİS: {{ajans_mersis}}. E-posta: {{ajans_eposta}}.
1.2. {{influencer_adi}} (“İçerik Üreticisi”). Sosyal medya hesabı: {{influencer_kullanici_adi}} ({{influencer_profil}}). T.C. kimlik / vergi no: {{influencer_tckn_vkn}}. Adres: {{influencer_adresi}}. E-posta: {{influencer_eposta}}. Telefon: {{influencer_telefon}}.
1.3. İçerik Üreticisi bir menajer ya da ajans aracılığıyla temsil ediliyorsa, temsilci bu sözleşmeyi İçerik Üreticisi adına imzalamaya yetkili olduğunu beyan eder; İçerik Üreticisi de sözleşmeyi ayrıca imzalar.

## MADDE 2 – TANIMLAR
Marka: Ajans’ın hizmet verdiği ve içeriklerin tanıtımını yaptığı reklam veren {{marka_unvani}} ({{marka_adi}}).
Kampanya: {{kampanya_adi}} çalışması.
Brief: Ajans’ın yazılı olarak (e-posta, WhatsApp, panel bağlantısı dahil) ilettiği içerik konusu, mesajlar, çekim planı, yasaklı unsurlar ve teslim tarihleri.
İçerik: Bu sözleşme kapsamında üretilen video, Reels, hikâye, fotoğraf ve bunların metin, ses ve müzikleri.

## MADDE 3 – KONU VE KAPSAM
3.1. Bu sözleşmenin konusu, İçerik Üreticisi’nin Kampanya için Brief’e uygun İçerik üretmesi, İçeriği kendi hesabında yayınlaması ve İçerik üzerindeki kullanım haklarını aşağıda yazılı kapsamda Ajans ve Marka’ya tanımasıdır.
3.2. Üretilecek içerikler: {{icerikler}}.
3.3. Çekim tarihi / yeri: {{cekim_tarihi}} – {{cekim_yeri}}. Taslak teslim tarihi: {{teslim_tarihi}}. Planlanan yayın tarihi: {{yayin_tarihi}}.
3.4. Çekim planında belirtilen kurallara (ör. kadrajda bulunmaması gereken ürünler, alkollü içki şişeleri, rakip marka unsurları, seçilen ürün ve konsept) uyulur. Marka’nın tabi olduğu yasal kısıtlamalar (alkol, tütün, sağlık beyanları, çocuklara yönelik reklam kuralları vb.) İçerik Üreticisi için de bağlayıcıdır.

## MADDE 4 – İÇERİK ONAY SÜRECİ
4.1. İçerik Üreticisi, İçeriğin taslağını yayından önce Ajans ile paylaşır; taslak Ajans aracılığıyla Marka’nın onayına sunulur.
4.2. İçerik, Ajans’ın yazılı onayı alınmadan yayınlanmaz. Ajans ve Marka’nın makul revizyon talepleri İçerik Üreticisi tarafından uygulanır. Brief’te ayrıca yazılmadıkça her içerik için iki revizyon hakkı vardır; Brief dışındaki yeni talepler ek iş sayılır ve taraflarca ayrıca kararlaştırılır.
4.3. Yayın tarihi Marka’nın onay süreçlerine göre değişebilir. Ancak İçerik, Brief’te belirtilen teslim tarihine kadar yayına hazır olmalıdır.
4.4. İçerik Üreticisi, onaylanan İçeriği onaylanan haliyle ve onaylanan tarih/saatte yayınlar; yayından sonra Ajans’ın yazılı onayı olmadan değiştirmez, arşivlemez ve en az 6 (altı) ay yayından kaldırmaz.
4.5. Marka talep ederse paylaşım platformun ortak paylaşım (Collab) ve “Ücretli ortaklık” özellikleriyle yapılır.

## MADDE 5 – REKLAM MEVZUATINA UYUM
5.1. İçerik bir ticari reklamdır. İçerik Üreticisi, 6502 sayılı Tüketicinin Korunması Hakkında Kanun, Ticari Reklam ve Haksız Ticari Uygulamalar Yönetmeliği (özellikle md. 23/A) ve Reklam Kurulu’nun sosyal medya etkileyicilerine ilişkin kılavuzuna uyar.
5.2. Her paylaşımda “Reklam” ya da “Tanıtım” ibaresi ile Marka’nın adı (ör. “Reklam – @{{marka_adi}}” ya da “@{{marka_adi}} ile iş birliği – Reklam”) yer alır. İbare, kullanıcının ekranı kaydırmadan ilk bakışta göreceği yerde, arka plandan ayırt edilebilir ve kolay okunur büyüklükte, diğer etiketlerden önce bulunur; platformun simge ve yazılarının altında kalmaz. İçerik birden fazla paylaşıma ya da biçime (hikâye, Reels, gönderi) yayılırsa ibare her birinde ayrıca yer alır. Yalnızca sesli içeriklerde yayının başında “{{marka_adi}} hakkında reklam/tanıtım içerir” denir. “#işbirliği” ibaresi tek başına yeterli değildir.
5.3. İçerik Üreticisi, ürün ya da hizmet hakkında gerçeğe aykırı, yanıltıcı, deneyimlemediği bir kullanımı deneyimlemiş gibi gösteren veya Brief’te onaylanmamış iddialarda (sağlık, indirim, fiyat, “en iyi” gibi karşılaştırmalı beyanlar dahil) bulunmaz. Yapay zekâ ile üretilmiş ya da değiştirilmiş görüntü/ses kullanılacaksa önceden Ajans’ın yazılı onayı alınır ve mevzuatın öngördüğü bildirim yapılır.
5.4. İçerik Üreticisi, bu madde hükümlerine aykırılık nedeniyle Ajans’a ya da Marka’ya verilen idari para cezası, durdurma kararı ve üçüncü kişi taleplerinden doğan zararları karşılar. Ajans’ın ya da Marka’nın Brief’te yazılı olarak verdiği talimattan kaynaklanan aykırılıklarda bu sorumluluk doğmaz.

## MADDE 6 – ÜCRET VE ÖDEME
6.1. Bu sözleşme kapsamındaki tüm işler için ücret {{ucret}} ({{ucret_yazi}} Türk lirası), vergiler hariçtir. Ödeme yöntemi: {{odeme_yontemi}}.
6.2. Ücret; İçeriğin onaylanan haliyle yayınlanması ve yasal belgenin (fatura, serbest meslek makbuzu ya da gider pusulası) Ajans’a ulaşmasından itibaren {{odeme_vadesi}} gün içinde İçerik Üreticisi’nin bildirdiği kendi adına kayıtlı banka hesabına ödenir.
6.3. Vergisel yükümlülükler mevzuata göre uygulanır. İçerik Üreticisi, 193 sayılı Gelir Vergisi Kanunu md. 20/B kapsamındaki sosyal içerik üreticiliği istisnasından yararlanıyorsa ödemenin bu amaçla açılmış özel banka hesabına yapılmasını ister ve hesap bilgisini yazılı bildirir; bu durumda stopaj bankaca kesilir. Ajans’ın yasal olarak kesmesi gereken vergiler ücretten mahsup edilir.
6.4. İçeriğin Brief’e aykırı ya da onaysız yayınlanması, teslim/yayın tarihlerinin İçerik Üreticisi’nden kaynaklanan nedenle kaçırılması veya Madde 5’e aykırılık halinde Ajans, aykırılık giderilinceye kadar ödemeyi durdurma ve Marka’nın uğradığı kayıpla orantılı olarak ücreti indirme hakkına sahiptir. Ajans bu durumu gerekçesiyle yazılı bildirir.
6.5. Ürün, hizmet, ulaşım ya da konaklama gibi aynî menfaatler ücretin parçası değildir; Brief’te ayrıca yazılır ve Madde 5 kapsamındaki bildirim yükümlülüğü bu menfaatler için de geçerlidir.

## MADDE 7 – FİKRİ HAKLAR VE KULLANIM İZNİ
7.1. İçerik üzerindeki eser sahipliği ve manevi haklar İçerik Üreticisi’ndedir. İçerik Üreticisi, 5846 sayılı Fikir ve Sanat Eserleri Kanunu md. 48 ve 52 uyarınca, aşağıdaki mali hakları münhasır olmayan biçimde Ajans’a ve Marka’ya tanır:
a) Çoğaltma hakkı (md. 22): İçeriği dijital ortamda kopyalama ve kaydetme.
b) Yayma hakkı (md. 23): İçeriği Marka’nın ve Ajans’ın sosyal medya hesaplarında, internet sitelerinde ve dijital mecralarda paylaşma.
c) Umuma iletim hakkı (md. 25): İçeriği internet ve sosyal medya aracılığıyla kamuya erişilebilir kılma.
ç) İşleme hakkı (md. 21): Yalnızca reklam kullanımı için kırpma, kısaltma, alt yazı, logo ve fiyat/kampanya bilgisi ekleme, format ve boyut uyarlaması; İçeriğin anlamını değiştiren ya da İçerik Üreticisi’nin itibarını zedeleyen işleme yapılamaz.
7.2. Organik kullanım: Ajans ve Marka, İçeriği yayın tarihinden itibaren 6 (altı) ay boyunca kendi sosyal medya hesaplarında yeniden paylaşabilir (repost).
7.3. Reklam kullanımı: Marka, İçeriği yayın tarihinden itibaren {{reklam_suresi}} ay boyunca ücretli dijital reklam kampanyalarında (Meta, TikTok, Google/YouTube vb.) kullanabilir. İçerik Üreticisi, bu amaçla Marka’ya platformların reklam izni/iş ortaklığı yetkisini verir.
7.4. Kullanım yeri tüm dünyadır (internet yayınının doğası gereği). Bu sürelerin sonunda yeni reklam kullanımı ve yeni paylaşım için İçerik Üreticisi ile iletişime geçilerek ayrıca anlaşılır; süre dolmadan başlatılmış organik paylaşımlar kaldırılmak zorunda değildir.
7.5. İçerik Üreticisi, İçerikte kullandığı müzik, yazı tipi, görsel ve diğer unsurlar için gerekli izinlere sahip olduğunu; üçüncü kişilerin haklarını ihlal etmediğini taahhüt eder. Platformun lisanslı müzik kütüphanesindeki eserler yalnızca platformun izin verdiği şekilde kullanılır; reklam kullanımı için lisanslı ya da telifsiz müzik tercih edilir.

## MADDE 8 – GÖRÜNTÜ VE KİŞİLİK HAKLARI
8.1. İçerik Üreticisi, İçerikte yer alan adının, kullanıcı adının, görüntüsünün ve sesinin Madde 7’deki kapsam ve sürelerle sınırlı olarak kullanılmasına izin verir (4721 sayılı TMK md. 24).
8.2. İçerikte üçüncü kişiler (çalışanlar, misafirler, çocuklar dahil) tanınabilir şekilde yer alacaksa, İçerik Üreticisi bu kişilerden (çocuklar için velilerinden) yazılı izin alır; izin alınamayan kişiler İçerikte tanınabilir şekilde yer almaz.

## MADDE 9 – TAAHHÜTLER, CEZAİ ŞART VE İPTAL
9.1. İçerik Üreticisi, İçeriğin Brief’e uygun hazırlanacağını ve belirtilen tarihlerde teslim edileceğini taahhüt eder.
9.2. Taraflardan birinin işi iptal etmesi ya da erteleme ihtiyacı doğması halinde, durum diğer tarafa en kısa sürede ve en geç çekimden 48 saat önce yazılı bildirilir.
9.3. İçerik Üreticisi’nin haklı bir sebep olmaksızın çekime katılmaması, İçeriği hiç yayınlamaması, onaysız ya da Brief’e aykırı yayın yapması, Madde 5’teki bildirim yükümlülüğünü yerine getirmemesi ya da gizlilik yükümlülüğünü ihlal etmesi halinde, ödenmiş ücret varsa iade edilir ve İçerik Üreticisi kararlaştırılan ücret tutarında cezai şartı Ajans’a öder (TBK md. 179). Ajans’ın cezai şartı aşan zararını ispat ederek talep hakkı saklıdır (TBK md. 180).
9.4. Hastalık, kaza, yakın kaybı ve benzeri belgelenen haklı sebeplerle çekime katılamama halinde cezai şart uygulanmaz; taraflar yeni bir tarih belirler, belirlenemezse sözleşme karşılıklı ve tazminatsız sona erer.
9.5. Ajans’ın ya da Marka’nın çekimden 48 saatten daha kısa süre kala iptal etmesi halinde, İçerik Üreticisi’nin belgelendirdiği makul yol ve hazırlık giderleri Ajans tarafından karşılanır.

## MADDE 10 – GİZLİLİK VE MÜNHASIRLIK
10.1. Kampanya ayrıntıları, ücret, Brief ve yayından önceki İçerik gizlidir; İçerik Üreticisi bunları yayın tarihinden önce üçüncü kişilerle (diğer markalar ve ajanslar dahil) paylaşmaz. Ücret, sözleşme sona erdikten sonra da gizlidir.
10.2. Sektörel münhasırlık: İçerik Üreticisi, yayın tarihinden önceki ve sonraki {{munhasirlik_gun}} gün içinde Marka’nın doğrudan rakibi olan markalarla aynı ürün kategorisinde tanıtım yapmaz. Bu alan boş bırakılırsa münhasırlık yükümlülüğü yoktur.

## MADDE 11 – PERFORMANS VERİLERİ
İçerik Üreticisi, yayından sonraki 7 (yedi) gün içinde ve Ajans’ın talebi halinde kampanya bitiminde, İçeriğe ait istatistikleri (erişim, izlenme, beğeni, yorum, kaydetme, paylaşım, hikâye görüntülenme ve bağlantı tıklamaları) ekran görüntüsü olarak Ajans’a iletir. Bu veriler Marka’ya sunulan sonuç raporunda kullanılır.

## MADDE 12 – KİŞİSEL VERİLER
Taraflar, birbirlerine ait kişisel verileri yalnızca bu sözleşmenin kurulması ve ifası, faturalama ve yasal yükümlülükler amacıyla, 6698 sayılı Kişisel Verilerin Korunması Kanunu md. 5/2-c ve ç kapsamında işler; gerekli teknik ve idari tedbirleri alır. İçerik Üreticisi’nin iletişim bilgileri Marka ile yalnızca kampanyanın yürütülmesi için gerektiği ölçüde paylaşılabilir. Ajans’ın aydınlatma metni {{ajans_web}} adresindedir.

## MADDE 13 – TARAFLARIN İLİŞKİSİ
Bu sözleşme bağımsız bir iş/hizmet ilişkisi kurar; taraflar arasında iş sözleşmesi, ortaklık ya da temsil ilişkisi doğmaz. İçerik Üreticisi, Ajans’ı ya da Marka’yı temsilen beyanda bulunamaz.

## MADDE 14 – MÜCBİR SEBEP
Doğal afet, salgın, savaş, kamu otoritesi kararları ve platform kaynaklı genel erişim sorunları gibi tarafların kontrolü dışındaki olaylar süresince yükümlülükler askıya alınır. Mücbir sebep 30 günü aşarsa taraflar sözleşmeyi tazminatsız feshedebilir; ifa edilen işin bedeli ödenir.

## MADDE 15 – FESİH
Taraflardan birinin bu sözleşmeye esaslı aykırılığı ve yazılı bildirime rağmen 3 (üç) iş günü içinde aykırılığı gidermemesi halinde diğer taraf sözleşmeyi feshedebilir. Fesih, Madde 7’de daha önce yayınlanmış İçerik için tanınan kullanım izinlerini ortadan kaldırmaz; ancak ücreti ödenmemiş İçerik için kullanım izni doğmaz.

## MADDE 16 – BİLDİRİMLER
Taraflar, Madde 1’deki e-posta adreslerine yapılan bildirimlerin geçerli olduğunu kabul eder. İçerik onayı ve günlük koordinasyon WhatsApp gibi anlık mesajlaşma yoluyla da yapılabilir; bu yazışmalar delil niteliğindedir.

## MADDE 17 – UYGULANACAK HUKUK VE UYUŞMAZLIKLAR
Bu sözleşmeye Türkiye Cumhuriyeti hukuku uygulanır. Taraflar uyuşmazlıkları öncelikle iyi niyetle görüşerek çözmeye çalışır. Mevzuatın dava şartı olarak öngördüğü hallerde dava açılmadan önce arabulucuya başvurulur. Taraflar tacir ise uyuşmazlıklarda İstanbul Anadolu Mahkemeleri ve İcra Daireleri yetkilidir (HMK md. 17); aksi halde genel yetki kuralları uygulanır.

## MADDE 18 – DAMGA VERGİSİ VE YÜRÜRLÜK
Bu sözleşmeden doğan damga vergisi taraflarca yarı yarıya karşılanır. 18 (on sekiz) maddeden oluşan bu sözleşme {{tarih}} tarihinde iki nüsha olarak (ya da güvenli elektronik imzayla) imzalanarak yürürlüğe girmiştir.

AJANS
{{ajans_unvani}}
Yetkili adı soyadı / imza:

İÇERİK ÜRETİCİSİ
{{influencer_adi}}
İmza:
`,
  },
  {
    key: 'infy_marka_v1', party: 'marka', name: 'Marka Hizmet Sözleşmesi – Influencer Pazarlama (Infy temel)',
    body: `INFLUENCER PAZARLAMA HİZMET SÖZLEŞMESİ

## MADDE 1 – TARAFLAR
1.1. {{ajans_unvani}} (“Ajans” ya da “Infy”). Adres: {{ajans_adresi}}. Vergi dairesi / no: {{ajans_vergi_dairesi}} / {{ajans_vergi_no}}. MERSİS: {{ajans_mersis}}. E-posta: {{ajans_eposta}}.
1.2. {{marka_unvani}} (“Marka” ya da “Reklam Veren”). Adres: {{marka_adresi}}. Vergi dairesi / no: {{marka_vergi_dairesi}} / {{marka_vergi_no}}. Yetkili: {{marka_yetkili}}. E-posta: {{marka_eposta}}. Telefon: {{marka_telefon}}.

## MADDE 2 – KONU
Bu sözleşmenin konusu, Ajans’ın Marka’nın {{marka_adi}} markası için {{kampanya_adi}} kampanyası kapsamında sosyal medya içerik üreticileri (“İçerik Üreticileri”) ile influencer pazarlama hizmetini planlaması, yürütmesi ve raporlamasıdır.

## MADDE 3 – HİZMETİN KAPSAMI
3.1. Ajans’ın hizmetleri: kampanya stratejisi ve Brief hazırlığı; İçerik Üreticisi önerisi ve Marka onayıyla seçimi; İçerik Üreticileriyle sözleşme, çekim planı ve koordinasyon; içerik taslaklarının Marka onayına sunulması; yayın takibi; kampanya sonrası sonuç raporu.
3.2. Kampanya dönemi: {{kampanya_baslangic}} – {{kampanya_bitis}}. Kampanya içeriği ve İçerik Üreticileri, Marka’nın onayladığı teklif ve eklerinde gösterilir; teklif bu sözleşmenin ekidir.
3.3. Teklifte yazılı olmayan işler (ek içerik, ek İçerik Üreticisi, prodüksiyon, ücretli reklam yönetimi, mekân, ürün gönderimi vb.) ek teklif ve Marka’nın yazılı onayıyla yapılır.

## MADDE 4 – MARKA’NIN YÜKÜMLÜLÜKLERİ
4.1. Marka; ürün ve hizmetleri, fiyatları, kampanya koşulları ve iddiaları hakkında doğru, güncel ve mevzuata uygun bilgi verir. Brief’teki iddiaların (sağlık, çevre, indirim, fiyat, karşılaştırma dahil) doğruluğundan ve ispatından Marka sorumludur.
4.2. Marka, ürün ve hizmet tanıtımı için gereken ürünleri, mekânı ve yetkili kişiyi kararlaştırılan tarihte hazır bulundurur.
4.3. Marka, Ajans’ın onaya sunduğu içerik taslaklarına {{onay_suresi}} iş günü içinde yazılı (e-posta, WhatsApp ya da panel onay bağlantısı) olarak döner. Bu sürede dönüş yapılmaması halinde yayın tarihi ertelenebilir ve Ajans gecikmeden doğan sonuçlardan sorumlu tutulamaz.
4.4. Marka, kendi markasına ait logo, ticari ad ve görsellerin kampanyada kullanılmasına izin verir ve bunların üçüncü kişilerin haklarını ihlal etmediğini taahhüt eder.

## MADDE 5 – REKLAM MEVZUATINA UYUM
5.1. Taraflar, 6502 sayılı Tüketicinin Korunması Hakkında Kanun, Ticari Reklam ve Haksız Ticari Uygulamalar Yönetmeliği (özellikle md. 23/A) ve Reklam Kurulu’nun sosyal medya etkileyicilerine ilişkin kılavuzuna uyar.
5.2. Tüm içeriklerde “Reklam” ya da “Tanıtım” ibaresi ve Marka’nın adı, ilk bakışta görülecek şekilde ve diğer etiketlerden önce yer alır. Marka, bu bildirimin kaldırılmasını, gizlenmesini ya da reklamın örtülü yapılmasını talep edemez.
5.3. Ajans, İçerik Üreticilerini bu kurallar hakkında bilgilendirir, sözleşmelerine uyum yükümlülüğünü koyar ve yayınları takip eder. Marka’nın verdiği bilgi ya da talimattan kaynaklanan aykırılıklarda sorumluluk Marka’dadır.

## MADDE 6 – BEDEL VE ÖDEME
6.1. Hizmet bedeli, onaylanan teklifte gösterilen {{hizmet_bedeli}} (KDV hariç) tutarıdır; KDV ayrıca faturalandırılır.
6.2. Ödeme planı: {{odeme_plani}}. Faturalar, fatura tarihinden itibaren {{odeme_vadesi}} gün içinde Ajans’ın fatura üzerinde gösterdiği banka hesabına ödenir.
6.3. Vadesinde ödenmeyen tutarlar için 3095 sayılı Kanuni Faiz ve Temerrüt Faizine İlişkin Kanun md. 2/2 uyarınca ticari temerrüt faizi uygulanır. Ödeme yapılmadıkça Ajans yeni içeriklerin yayınını durdurabilir.
6.4. Ajans’ın İçerik Üreticilerine ödediği ücretler ile ajans hizmet bedeli arasındaki dağılım ticari sır niteliğindedir ve Marka’ya ayrıca açıklanmaz.

## MADDE 7 – İÇERİKLERİN KULLANIM HAKLARI
7.1. İçerikler İçerik Üreticilerinin eseridir. Ajans, İçerik Üreticilerinden aldığı izinler kapsamında Marka’ya şu hakları münhasır olmayan biçimde tanır: İçerikleri yayın tarihinden itibaren 6 (altı) ay boyunca Marka’nın kendi sosyal medya hesaplarında paylaşma; teklifte reklam kullanım süresi gösterilmişse {{reklam_suresi}} ay boyunca ücretli dijital reklamlarda kullanma, bu amaçla kırpma, alt yazı, logo ve kampanya bilgisi ekleme.
7.2. Bu sürelerin bitiminde yeni kullanım için Ajans aracılığıyla İçerik Üreticisiyle ayrıca anlaşılır. Süre dışında ya da kapsam dışında (televizyon, açık hava, basılı yayın vb.) kullanım, İçerik Üreticisinin haklarını ihlal eder ve doğacak taleplerden Marka sorumludur.
7.3. Ajans’ın hazırladığı strateji, sunum ve raporların fikri hakları Ajans’tadır; Marka bunları kendi iç kullanımı için serbestçe kullanabilir.

## MADDE 8 – PERFORMANS VE RAPORLAMA
8.1. Ajans, kampanya sonunda içeriklerin izlenme, beğeni, yorum ve (İçerik Üreticisinin paylaştığı ölçüde) kaydetme, paylaşım ve erişim verilerini içeren sonuç raporunu PDF ya da web bağlantısı olarak Marka’ya sunar.
8.2. Sosyal medya platformlarının algoritmaları Ajans’ın kontrolünde değildir; teklifte gösterilen tahmini erişim ve izlenme rakamları taahhüt değildir. Ajans, içeriklerin onaylanan içerik sayısı ve niteliğinde yayınlanmasını taahhüt eder.
8.3. Bir İçerik Üreticisi yükümlülüğünü yerine getirmezse Ajans, Marka’nın onayıyla eşdeğer bir İçerik Üreticisi ile içeriği tamamlar ya da o içeriğe düşen bedeli bir sonraki faturadan düşer veya iade eder.

## MADDE 9 – İPTAL VE ERTELEME
9.1. Marka, onaylı kampanyayı ilk çekimden en az 7 (yedi) gün önce yazılı bildirerek iptal edebilir; bu durumda Ajans’ın o tarihe kadar yaptığı işler ve İçerik Üreticilerine karşı doğmuş yükümlülükler (iptal bedelleri dahil) Marka’ya faturalandırılır.
9.2. İlk çekime 7 (yedi) günden az süre kala ya da çekimler başladıktan sonra yapılan iptallerde, iptal edilen içeriklere ait bedelin tamamı ödenir.
9.3. Erteleme talepleri İçerik Üreticilerinin uygunluğuna göre karşılanır; ertelemeden doğan ek maliyetler Marka’ya aittir.

## MADDE 10 – GİZLİLİK
Taraflar, bu sözleşme kapsamında öğrendikleri ticari bilgileri, fiyatları, kampanya ayrıntılarını ve yayından önceki içerikleri gizli tutar; yasal zorunluluklar dışında üçüncü kişilerle paylaşmaz. Bu yükümlülük sözleşme sona erdikten sonra 2 (iki) yıl devam eder.

## MADDE 11 – KİŞİSEL VERİLER
Taraflar, birbirlerinden aldıkları kişisel verileri yalnızca bu sözleşmenin ifası ve yasal yükümlülükler amacıyla, 6698 sayılı Kişisel Verilerin Korunması Kanunu’na uygun şekilde işler. İçerik Üreticilerinin kişisel verileri Marka ile yalnızca kampanyanın yürütülmesi için gerektiği ölçüde paylaşılır; Marka bu verileri başka amaçla kullanmaz.

## MADDE 12 – SORUMLULUĞUN SINIRI
Ajans’ın bu sözleşmeden doğan toplam sorumluluğu, kasıt ve ağır ihmal halleri saklı kalmak üzere, ilgili kampanya için Marka’nın ödediği hizmet bedeliyle sınırlıdır. Dolaylı zararlar ve kâr kaybı talep edilemez (TBK md. 115 sınırları saklıdır).

## MADDE 13 – MÜCBİR SEBEP
Doğal afet, salgın, savaş, kamu otoritesi kararları, ulusal yas ve platform kaynaklı genel erişim sorunları gibi tarafların kontrolü dışındaki olaylar süresince yükümlülükler askıya alınır; yayın takvimi taraflarca yeniden belirlenir. Mücbir sebep 30 günü aşarsa taraflar sözleşmeyi tazminatsız feshedebilir; o tarihe kadar ifa edilen işin bedeli ödenir.

## MADDE 14 – SÜRE VE FESİH
Bu sözleşme imza tarihinde yürürlüğe girer ve kampanyaya ait tüm yükümlülükler (ödemeler ve kullanım süreleri dahil) tamamlanınca sona erer. Taraflardan birinin esaslı aykırılığı ve yazılı bildirime rağmen 7 (yedi) gün içinde aykırılığı gidermemesi halinde diğer taraf sözleşmeyi feshedebilir; fesih tarihine kadar ifa edilen işlerin bedeli ödenir.

## MADDE 15 – BİLDİRİMLER
Taraflar, Madde 1’deki e-posta adreslerine yapılan bildirimlerin geçerli olduğunu kabul eder. İçerik onayları panel onay bağlantısı, e-posta ya da WhatsApp üzerinden yapılabilir; bu kayıtlar delil niteliğindedir (HMK md. 193).

## MADDE 16 – UYGULANACAK HUKUK VE UYUŞMAZLIKLAR
Bu sözleşmeye Türkiye Cumhuriyeti hukuku uygulanır. Ticari davalarda dava açılmadan önce arabulucuya başvurulması zorunludur (6102 sayılı TTK md. 5/A). Uyuşmazlıklarda İstanbul Anadolu Mahkemeleri ve İcra Daireleri yetkilidir (HMK md. 17).

## MADDE 17 – DAMGA VERGİSİ VE YÜRÜRLÜK
Bu sözleşmeden doğan damga vergisi taraflarca yarı yarıya karşılanır. Onaylanan teklif bu sözleşmenin ekidir; çelişki halinde bu sözleşme hükümleri uygulanır. 17 (on yedi) maddeden oluşan bu sözleşme {{tarih}} tarihinde iki nüsha olarak (ya da güvenli elektronik imzayla) imzalanmıştır.

AJANS
{{ajans_unvani}}
Yetkili adı soyadı / imza:

MARKA
{{marka_unvani}}
Yetkili adı soyadı / imza:
`,
  },
];

// Formda kolay doldurulsun diye ek alan etiketleri (otomatik dolmaz)
export const PRESET_FIELD_LABELS = {
  influencer_tckn_vkn: 'Influencer T.C. kimlik / vergi no', influencer_adresi: 'Influencer adresi', cekim_tarihi: 'Çekim tarihi', cekim_yeri: 'Çekim yeri',
  teslim_tarihi: 'Taslak teslim tarihi', yayin_tarihi: 'Yayın tarihi', odeme_vadesi: 'Ödeme vadesi (gün)', munhasirlik_gun: 'Münhasırlık süresi (gün, boşsa yok)',
  onay_suresi: 'Marka onay süresi (iş günü)', hizmet_bedeli: 'Hizmet bedeli (KDV hariç)', odeme_plani: 'Ödeme planı',
};
