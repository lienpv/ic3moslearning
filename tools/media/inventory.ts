export interface MediaInventoryInput{
 objects:string[];
 questionImages:string[];
 optionImages:string[];
 snapshotImages:string[];
 copyImages:string[];
 livePreviewImages:string[];
}
export interface MediaInventoryResult{
 referenced:string[];
 orphan:string[];
 referenceCounts:Record<string,number>;
}
export function inventoryMedia(input:MediaInventoryInput):MediaInventoryResult{
 const counts:Record<string,number>={};
 for(const value of [
  ...input.questionImages,
  ...input.optionImages,
  ...input.snapshotImages,
  ...input.copyImages,
  ...input.livePreviewImages,
 ])counts[value]=(counts[value]||0)+1;
 const objects=[...new Set(input.objects)];
 return {
  referenced:Object.keys(counts).sort(),
  orphan:objects.filter(path=>!counts[path]).sort(),
  referenceCounts:counts,
 };
}
