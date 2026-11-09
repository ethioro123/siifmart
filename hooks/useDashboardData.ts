import { useStore } from '../contexts/CentralStore';
import { useTerritoryOverview } from './useTerritoryOverview';
import { useGroupCommand } from './useGroupCommand';
import { useSiteCommand } from './useSiteCommand';
import { isCorporateHqDirectorateRole } from '../utils/roleSegregation';
import { isTerritoryOverviewRole } from '../utils/territoryOverview';
export function useDashboardData() {
    const { user }=useStore();
    const countryWide=isCorporateHqDirectorateRole(user?.role || '');
    const territorial=countryWide || isTerritoryOverviewRole(user?.role) || user?.role==='area_operations_manager';
    const territory=useTerritoryOverview(countryWide?'country':undefined,territorial);
    const group=useGroupCommand();
    const workplace=useSiteCommand(true);
    const rows=territorial?territory.rows:workplace.query.data?[workplace.query.data]:[];
    const country=territorial?territory.country:workplace.site?.country || territory.country;
    const complete=territorial?territory.complete&&!territory.empty:workplace.allowed&&workplace.query.isSuccess&&Boolean(workplace.query.data);
    const error=territorial?territory.error:workplace.query.isError;
    const scopeLabel=territorial?(countryWide?'All regions':territory.regions[0]?.name || 'Assigned territory'):workplace.site?.name || 'Assigned workplace';
    const refresh=()=>{if(group.enabled)group.refresh();if(territorial)territory.refresh();if(workplace.allowed&&workplace.region)void workplace.query.refetch();};
    return {user,territorial,countryWide,territory,group,workplace,rows,country,complete,error,scopeLabel,refresh};
}
