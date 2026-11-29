import { describe, expect, it } from 'vitest';
import { identifyConnectedTargets, inspectFirmwareFilename, qualifyFirmware } from '../src/lib/repair-intelligence';
describe('Device DNA', () => {
  const usb = (serial:string|null,uid:string) => ({ deviceUid:uid,serialNumber:serial, platformHint:'android-samsung', manufacturer:'Samsung', productName:'SAMSUNG_Android',vendorId:0x04e8,productId:0x6860,mode:'normal',evidenceSource:'USB descriptor' }) as any;
  const adb = (serial:string,authorized=true) => ({serial,state:'device',authorized,evidenceSource:'adb devices'}) as any;
  it('merges only an exact matching USB/ADB serial', () => {
    const result=identifyConnectedTargets([usb('R9WN929QFKJ','usb-a')],[adb('R9WN929QFKJ')]);
    expect(result).toHaveLength(1);
    expect(result[0].transports).toEqual(['usb','adb']);
    expect(result[0].manufacturer).toBe('Samsung');
  });
  it('never merges devices based only on vendor or unknown serial', () => {
    expect(identifyConnectedTargets([usb(null,'a'),usb(null,'b')],[adb('another')])).toHaveLength(3);
  });
  it('does not merge duplicate USB serial descriptors with ADB', () => {
    const result = identifyConnectedTargets([usb('DUPLICATE','usb-a'), usb('DUPLICATE','usb-b')], [adb('DUPLICATE')]);
    expect(result).toHaveLength(3);
    expect(result.filter(t => t.transports.includes('usb')).every(t => !t.authorized)).toBe(true);
    expect(result.filter(t => t.transports.includes('adb'))).toHaveLength(1);
  });
  it('ignores unrelated accessories and does not invent models', () => {
    const result=identifyConnectedTargets([usb('S','a'),{...usb('X','b'),platformHint:'peripheral'}],[]);
    expect(result).toHaveLength(1);
    expect(result[0].model).toBeNull();
  });
});
describe('Firmware preflight', () => {
  it('extracts family/slot without claiming signature or binary proof', () => {
    const f=inspectFirmwareFilename('BL_SM-A715F_SOME_RELEASE.tar.md5');
    expect(f.slot).toBe('BL'); expect(f.model).toBe('SM-A715F'); expect(f.binaryRevision).toBeNull();
    expect(qualifyFirmware(f,'SM-A715F',false,false).status).toBe('blocked');
  });
  it('detects mismatch and refuses unsupported images', () => {
    const f=inspectFirmwareFilename('AP_SM-A715F_v1.tar.md5');
    expect(qualifyFirmware(f,'SM-T500',false,false).findings).toContain('Device and firmware models conflict');
    expect(inspectFirmwareFilename('unknown.dat').family).toBe('unknown');
  });
});

describe('Manufacturer service qualification', async () => {
  const {classifyServicePlatform, qualifyCscChange} = await import('../src/lib/repair-intelligence');
  it('keeps Samsung Download transport separate from write qualification', () => {
    const target = {key:'1',label:'Galaxy',manufacturer:'Samsung',model:null,serial:null,vendorId:0x04e8,productId:0x685d,modes:['download-mode'],transports:['usb'],authorized:false,evidence:['USB']} as any;
    const result = classifyServicePlatform(target);
    expect(result.platform).toBe('samsung-download');
    expect(result.qualifiedForFirmwareWrite).toBe(false);
  });
  it('identifies Apple DFU and Qualcomm EDL without enabling service writes', () => {
    const base = {key:'1',label:'device',manufacturer:null,model:null,serial:null,transports:['usb'],authorized:false,evidence:['USB']} as any;
    expect(classifyServicePlatform({...base,vendorId:0x05ac,modes:['dfu']}).platform).toBe('apple-recovery-dfu');
    expect(classifyServicePlatform({...base,vendorId:0x05c6,modes:['edl 9008']}).qualifiedForFirmwareWrite).toBe(false);
  });
  it('refuses unsupported CSC or unknown multi-CSC state', () => {
    expect(qualifyCscChange('TMB','ATT','SM-S911U',null).eligible).toBe(false);
    expect(qualifyCscChange('TMB','ATT','SM-S911U',['TMB']).findings).toContain('Destination CSC not in verified device multi-CSC set');
  });
});


describe('model registry fail-closed identity', async () => {
  const { identifyVendor, DEVICE_VENDOR_REGISTRY } = await import('../src/lib/repair-intelligence');
  it('uses a known VID only for manufacturer, not an invented model', () => {
    expect(identifyVendor(0x04e8)).toBe('Samsung');
    expect(identifyVendor(0xffff)).toBeNull();
    expect(DEVICE_VENDOR_REGISTRY.every(entry => entry.source === 'built-in')).toBe(true);
  });
});

describe('published firmware checksums', async () => {
  const { compareFirmwareSha256 } = await import('../src/lib/repair-intelligence');
  const sample = 'a'.repeat(64);
  it('requires 64 hexadecimal characters', () => {
    expect(compareFirmwareSha256(sample, '123').status).toBe('invalid');
    expect(compareFirmwareSha256(sample, '').status).toBe('not-provided');
  });
  it('distinguishes matching hashes from mismatches without claiming OEM signature trust', () => {
    expect(compareFirmwareSha256(sample, sample.toUpperCase()).status).toBe('match');
    expect(compareFirmwareSha256(sample, 'b'.repeat(64)).status).toBe('mismatch');
    expect(compareFirmwareSha256(sample, sample).message).toContain('unverified');
  });
});
