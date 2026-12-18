import { ArrowLeftRight, Calculator, CreditCard, History, Layers, Table2, Tag } from 'lucide-react';

export type ActiveTab =
  | 'pricing'
  | 'mechanics'
  | 'subscriptions'
  | 'promos'
  | 'tokens'
  | 'simulator'
  | 'changelog';

interface NavigationProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  counts: {
    models: number;
    vendors: number;
    subscriptions: number;
    promos: number;
    tokenRules: number;
    changelog: number;
  };
}

export function Navigation({ activeTab, onTabChange, counts }: NavigationProps) {
  const tabs: { id: ActiveTab; label: string; count?: number; icon: typeof Table2 }[] = [
    { id: 'pricing', label: 'API 比价表', count: counts.models, icon: Table2 },
    { id: 'mechanics', label: '计费机制矩阵', count: counts.vendors, icon: Layers },
    { id: 'subscriptions', label: '订阅与套餐', count: counts.subscriptions, icon: CreditCard },
    { id: 'promos', label: '区域限时优惠', count: counts.promos, icon: Tag },
    { id: 'tokens', label: 'Token 换算器', count: counts.tokenRules, icon: ArrowLeftRight },
    { id: 'simulator', label: '成本模拟器', icon: Calculator },
    { id: 'changelog', label: '调价日志与更新源', count: counts.changelog, icon: History },
  ];

  return (
    <nav className="nav-bar" aria-label="主功能导航">
      <div className="nav-inner">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`nav-tab-${tab.id}`}
              type="button"
              className={`nav-tab ${isActive ? 'active' : ''}`}
              onClick={() => onTabChange(tab.id)}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
              {tab.count !== undefined && <span className="nav-count">{tab.count}</span>}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
