'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { updateHolding } from '@/hooks/use-dashboard';
import { yuanInputToCents } from '@/lib/format';

export interface HoldingEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  etfCode?: string;
  etfName?: string;
  currentShares?: number;
  currentCostPriceCents?: number;
  currentMarketValueCents?: number;
  allEtfs: { code: string; name: string }[];
  onSaved?: () => void;
}

export function HoldingEditDialog({
  open,
  onOpenChange,
  etfCode,
  etfName,
  currentShares,
  currentCostPriceCents,
  currentMarketValueCents,
  allEtfs,
  onSaved,
}: HoldingEditDialogProps) {
  const [selectedEtf, setSelectedEtf] = useState(etfCode ?? '');
  const [shares, setShares] = useState(currentShares ? String(currentShares) : '');
  const [costPrice, setCostPrice] = useState(currentCostPriceCents ? (currentCostPriceCents / 100).toString() : '');
  const [marketPrice, setMarketPrice] = useState(currentMarketValueCents && currentShares ? (currentMarketValueCents / currentShares / 100).toString() : '');
  const [saving, setSaving] = useState(false);

  // Reset when dialog opens
  useState(() => {
    if (open) {
      setSelectedEtf(etfCode ?? '');
      setShares(currentShares ? String(currentShares) : '');
      setCostPrice(currentCostPriceCents ? (currentCostPriceCents / 100).toString() : '');
      setMarketPrice(currentMarketValueCents && currentShares ? (currentMarketValueCents / currentShares / 100).toString() : '');
    }
  });

  const handleSave = async () => {
    const code = etfCode ?? selectedEtf;
    if (!code) {
      toast.error('请选择 ETF');
      return;
    }
    const sharesNum = parseInt(shares, 10);
    const costCents = yuanInputToCents(costPrice);
    const marketCents = yuanInputToCents(marketPrice);

    if (!sharesNum || sharesNum < 0) {
      toast.error('请输入有效的持仓份额');
      return;
    }
    if (!costCents) {
      toast.error('请输入有效的成本价');
      return;
    }

    setSaving(true);
    try {
      const mvc = marketCents ? marketCents * sharesNum : costCents * sharesNum;
      const res = await updateHolding({
        etfCode: code,
        shares: sharesNum,
        costPriceCents: costCents,
        marketValueCents: mvc,
        source: 'manual',
      });
      if (res.ok) {
        toast.success('持仓已更新', {
          description: `${etfName ?? code}: ${sharesNum} 份 @ ¥${(costCents / 100).toFixed(3)}`,
        });
        onOpenChange(false);
        onSaved?.();
      } else {
        toast.error('更新失败', { description: res.error });
      }
    } catch (e) {
      toast.error('请求失败', { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>编辑持仓</DialogTitle>
          <DialogDescription>
            手工录入或修改 ETF 持仓。修改后会生成审计记录。
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          {!etfCode && (
            <div>
              <Label htmlFor="etf-select">选择 ETF</Label>
              <Select value={selectedEtf} onValueChange={setSelectedEtf}>
                <SelectTrigger id="etf-select">
                  <SelectValue placeholder="选择 ETF" />
                </SelectTrigger>
                <SelectContent>
                  {allEtfs.map((e) => (
                    <SelectItem key={e.code} value={e.code}>
                      {e.name} ({e.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {etfCode && (
            <div className="rounded-md bg-muted/50 px-3 py-2 text-sm">
              <span className="text-muted-foreground">ETF: </span>
              <span className="font-medium">{etfName} ({etfCode})</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="shares">持仓份额</Label>
              <Input
                id="shares"
                type="number"
                value={shares}
                onChange={(e) => setShares(e.target.value)}
                placeholder="如 12000"
              />
            </div>
            <div>
              <Label htmlFor="cost-price">成本价 (元)</Label>
              <Input
                id="cost-price"
                type="number"
                step="0.001"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="如 4.120"
              />
            </div>
          </div>
          <div>
            <Label htmlFor="market-price">当前价 (元)</Label>
            <Input
              id="market-price"
              type="number"
              step="0.001"
              value={marketPrice}
              onChange={(e) => setMarketPrice(e.target.value)}
              placeholder="留空则使用成本价计算市值"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              市值 = 当前价 × 份额
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
          <Button onClick={handleSave} disabled={saving} className="gap-1.5">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
