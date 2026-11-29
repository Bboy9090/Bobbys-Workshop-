// Curated discovery directory, NOT an inventory of verified firmware packages.
// Source listings are informational; they never authorize download, unlocking or flashing.
export type FirmwareSource = {
  brand: string;
  source: string;
  url: string;
  access: 'public-image' | 'official-recovery-tool' | 'support-portal' | 'manual-verification';
  notes: string;
};
const sources: FirmwareSource[] = [
  {brand:'Apple',source:'Apple device recovery',url:'https://support.apple.com/en-us/118106',access:'official-recovery-tool',notes:'Finder / Apple Devices; signed IPSW eligibility and model must be checked at restore time'},
  {brand:'Samsung',source:'Samsung Smart Switch',url:'https://www.samsung.com/us/support/owners/app/smart-switch',access:'official-recovery-tool',notes:'Recovery availability varies by model and region; third-party archives are not OEM attestations'},
  {brand:'Google Pixel',source:'Pixel full OTA images',url:'https://developers.google.com/android/ota',access:'public-image',notes:'Prefer official matching OTA; read device/build and anti-rollback warnings'},
  {brand:'Google Pixel',source:'Pixel factory images',url:'https://developers.google.com/android/images',access:'public-image',notes:'Factory flashing may erase data and require an unlocked bootloader'},
  {brand:'Motorola',source:'Motorola Rescue and Smart Assistant',url:'https://en-us.support.motorola.com/app/rsa',access:'official-recovery-tool',notes:'Rescue eligibility depends on supported device and software channel'},
  {brand:'Lenovo',source:'Lenovo support',url:'https://support.lenovo.com/',access:'support-portal',notes:'Tablet and handset recovery resources vary by product'},
  {brand:'Sony Xperia',source:'Xperia support',url:'https://www.sony.com/electronics/support/mobile-phones-tablets',access:'support-portal',notes:'Check Xperia model and available repair software'},
  {brand:'Xiaomi',source:'Xiaomi support',url:'https://www.mi.com/global/support/',access:'support-portal',notes:'Region, bootloader status and model variants need manual verification'},
  {brand:'Redmi',source:'Xiaomi support',url:'https://www.mi.com/global/support/',access:'support-portal',notes:'Check device codename and region'},
  {brand:'POCO',source:'POCO support',url:'https://www.po.co/global/support/',access:'support-portal',notes:'Check device codename and region'},
  {brand:'OnePlus',source:'OnePlus support',url:'https://service.oneplus.com/',access:'support-portal',notes:'Update packages are model and regional-channel dependent'},
  {brand:'OPPO',source:'OPPO support',url:'https://support.oppo.com/',access:'support-portal',notes:'Official recovery access varies by country'},
  {brand:'realme',source:'realme support',url:'https://www.realme.com/global/support',access:'support-portal',notes:'Region-specific support and recovery'},
  {brand:'vivo',source:'vivo support',url:'https://www.vivo.com/en/support',access:'support-portal',notes:'Model and country-specific resources'},
  {brand:'iQOO',source:'iQOO support',url:'https://www.iqoo.com/',access:'support-portal',notes:'Find regional support from device-specific site'},
  {brand:'Nothing',source:'Nothing support',url:'https://support.nothing.tech/',access:'support-portal',notes:'OTA and recovery instructions depend on model'},
  {brand:'CMF',source:'Nothing support',url:'https://support.nothing.tech/',access:'support-portal',notes:'CMF model-specific support'},
  {brand:'ASUS ROG / Zenfone',source:'ASUS support',url:'https://www.asus.com/support/',access:'support-portal',notes:'Model-specific BIOS/firmware/support downloads; confirm phone SKU'},
  {brand:'Nokia / HMD',source:'HMD support',url:'https://www.hmd.com/en_int/support',access:'support-portal',notes:'OEM-assisted recovery varies by product'},
  {brand:'HONOR',source:'HONOR support',url:'https://www.honor.com/global/support/',access:'support-portal',notes:'MagicOS region and variant verification required'},
  {brand:'HUAWEI',source:'HUAWEI support',url:'https://consumer.huawei.com/en/support/',access:'support-portal',notes:'Use model-matched recovery/update methods'},
  {brand:'ZTE',source:'ZTE support',url:'https://www.ztedevices.com/en/support/',access:'support-portal',notes:'Region and carrier restrictions may apply'},
  {brand:'nubia / RedMagic',source:'RedMagic support',url:'https://global.redmagic.gg/pages/support',access:'support-portal',notes:'Confirm global vs China variant and build'},
  {brand:'TCL',source:'TCL mobile support',url:'https://www.tcl.com/global/en/support',access:'support-portal',notes:'Firmware availability differs by device'},
  {brand:'Alcatel',source:'TCL support',url:'https://www.tcl.com/global/en/support',access:'support-portal',notes:'Legacy models may lack public image downloads'},
  {brand:'LG',source:'LG support',url:'https://www.lg.com/us/support',access:'support-portal',notes:'Legacy phone software may be unavailable'},
  {brand:'HTC',source:'HTC support',url:'https://www.htc.com/us/support/',access:'support-portal',notes:'Legacy support is model dependent'},
  {brand:'BlackBerry',source:'BlackBerry support',url:'https://www.blackberry.com/us/en/support',access:'manual-verification',notes:'Legacy phone firmware services may no longer operate'},
  {brand:'Fairphone',source:'Fairphone support',url:'https://support.fairphone.com/',access:'support-portal',notes:'Check officially published installation and recovery packages'},
  {brand:'SHIFTphone',source:'SHIFT support',url:'https://www.shift.ec/en/',access:'support-portal',notes:'Model-specific firmware availability'},
  {brand:'CAT / Bullitt',source:'Device support requires manual verification',url:'',access:'manual-verification',notes:'Manufacturer service availability and ownership must be confirmed'},
  {brand:'Ulefone',source:'Ulefone support',url:'https://www.ulefone.com/',access:'support-portal',notes:'Verify exact board and hardware revision'},
  {brand:'OUKITEL',source:'OUKITEL support',url:'https://oukitel.com/',access:'support-portal',notes:'Verify board revision and ROM provenance'},
  {brand:'Doogee',source:'Doogee support',url:'https://www.doogee.cc/',access:'support-portal',notes:'Confirm package authenticity and revision'},
  {brand:'UMIDIGI',source:'UMIDIGI support',url:'https://www.umidigi.com/',access:'support-portal',notes:'No package should be trusted based only on a matching name'},
  {brand:'Infinix',source:'Infinix support',url:'https://www.infinixmobility.com/',access:'support-portal',notes:'Country and hardware variant dependent'},
  {brand:'TECNO',source:'TECNO support',url:'https://www.tecno-mobile.com/',access:'support-portal',notes:'Country and hardware variant dependent'},
  {brand:'itel',source:'itel support',url:'https://www.itel-life.com/',access:'support-portal',notes:'Regional OEM resources vary'},
  {brand:'Meizu',source:'Meizu support',url:'https://www.meizu.com/',access:'support-portal',notes:'Regional Flyme firmware differences'},
  {brand:'Sharp AQUOS',source:'Sharp support',url:'https://global.sharp/',access:'support-portal',notes:'Carrier-specific models frequently require carrier service'},
  {brand:'Kyocera',source:'Kyocera support',url:'https://www.kyoceramobile.com/',access:'support-portal',notes:'Carrier and enterprise restrictions'},
  {brand:'Panasonic',source:'Panasonic support',url:'https://holdings.panasonic/global/',access:'support-portal',notes:'Legacy mobile hardware; manual product identification'},
  {brand:'Microsoft Lumia',source:'Microsoft support',url:'https://support.microsoft.com/',access:'manual-verification',notes:'Legacy Windows Phone recovery availability is uncertain'},
  {brand:'Razer Phone',source:'Razer support',url:'https://support.razer.com/',access:'support-portal',notes:'Legacy images may have limited availability'},
  {brand:'Essential PH-1',source:'Legacy discontinued device',url:'',access:'manual-verification',notes:'No current OEM firmware service verified'},
  {brand:'Amazon Fire',source:'Amazon device software updates',url:'https://www.amazon.com/gp/help/customer/display.html?nodeId=200529680',access:'support-portal',notes:'Fire OS builds differ by generation and hardware'},
  {brand:'Fujitsu / arrows',source:'Fujitsu support',url:'https://www.fujitsu.com/global/support/',access:'support-portal',notes:'Model and carrier verification required'},
  {brand:'Wiko',source:'Wiko support',url:'https://www.wikomobile.com/',access:'support-portal',notes:'Country availability and legacy device resources differ'},
  {brand:'BLU',source:'BLU support',url:'https://www.bluproducts.com/',access:'support-portal',notes:'Hardware revision must be checked'},
  {brand:'Lava',source:'Lava support',url:'https://www.lavamobiles.com/',access:'support-portal',notes:'Country and specific model revision required'},
  {brand:'Micromax',source:'Micromax support',url:'https://www.micromaxinfo.com/',access:'support-portal',notes:'Availability and package provenance need verification'},
  {brand:'Jio / LYF',source:'Jio support',url:'https://www.jio.com/help/',access:'support-portal',notes:'Carrier managed software updates'},
];
export const FIRMWARE_SOURCE_LIBRARY: readonly FirmwareSource[] = sources;
export function searchFirmwareSources(query: string): FirmwareSource[] {
  const q = query.trim().toLocaleLowerCase();
  return sources.filter(item => !q || [item.brand,item.source,item.notes].some(v => v.toLocaleLowerCase().includes(q)));
}
