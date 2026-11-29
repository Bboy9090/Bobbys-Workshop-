import {describe,it,expect} from 'vitest';
import {validateInventoryRecord,readInventoryJson,filterInventory} from '../src/lib/firmware-inventory';
const input={brand:'Samsung',model:'SM-S911U',build:'S911USQS5',region:'US',carrier:'TMB',version:'14',sourceUrl:'https://www.samsung.com/',sha256:'a'.repeat(64),filename:'BL.tar.md5'};
describe('local firmware inventory',()=>{
  it('records metadata but never certifies a package',()=>{
    const record=validateInventoryRecord(input);
    expect(record.state).toBe('discovered');
    expect(filterInventory([record],'TMB')).toHaveLength(1);
    expect(filterInventory([record],'Pixel')).toHaveLength(0);
  });
  it('rejects unsupported trust claims and invalid paths',()=>{
    expect(()=>validateInventoryRecord({...input,state:'hash-matched'})).toThrow();
    expect(()=>validateInventoryRecord({...input,filename:'../evil'})).toThrow();
    expect(()=>validateInventoryRecord({...input,sha256:'123'})).toThrow();
    expect(()=>validateInventoryRecord({...input,sourceUrl:'http://unsafe'})).toThrow();
  });
  it('blocks duplicate and malformed bulk imports',()=>{
    expect(()=>readInventoryJson(JSON.stringify([input,input]))).toThrow('Duplicate');
    expect(()=>readInventoryJson('{}')).toThrow();
    expect(readInventoryJson(JSON.stringify([input]))).toHaveLength(1);
  });
});
