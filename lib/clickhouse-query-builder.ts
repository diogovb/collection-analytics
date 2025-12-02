export type ClickHouseQueryParam = string | number | boolean | string[] | number[]

type ClauseType = 'prewhere' | 'where'
type ClauseFn = (alias?: string) => string

const withAlias = (alias: string | undefined, field: string) => (alias ? `${alias}.${field}` : field)

export class ClickHouseQueryBuilder {
    private readonly params: Record<string, ClickHouseQueryParam> = {}
    private readonly clauses: Record<ClauseType, ClauseFn[]> = {
        prewhere: [],
        where: [],
    }
    private paramCounter = 0

    private addParam(prefix: string, value: ClickHouseQueryParam) {
        const key = `${prefix}_${this.paramCounter++}`
        this.params[key] = value
        return key
    }

    private addClause(type: ClauseType, clause: ClauseFn) {
        this.clauses[type].push(clause)
    }

    addBrandFilter(brandName: string) {
        const param = this.addParam('brand', brandName)
        this.addClause('prewhere', (alias) => `${withAlias(alias, 'brand')} ILIKE {${param}:String}`)
    }

    addDateLowerBound(field: string, isoDate: string) {
        const param = this.addParam(`${field}_from`, isoDate)
        this.addClause('prewhere', (alias) => `${withAlias(alias, field)} >= toDateTime({${param}:DateTime})`)
    }

    addDateUpperBound(field: string, isoDate: string) {
        const param = this.addParam(`${field}_to`, isoDate)
        this.addClause('prewhere', (alias) => `${withAlias(alias, field)} < toDateTime({${param}:DateTime})`)
    }

    addArrayFilter(field: string, values: string[], mode: 'include' | 'exclude' = 'include') {
        if (!values || values.length === 0) return
        const param = this.addParam(field, values)
        const operator = mode === 'exclude' ? 'NOT IN' : 'IN'
        this.addClause('where', (alias) => `${withAlias(alias, field)} ${operator} {${param}:Array(String)}`)
    }

    addSearchFilter(field: string, pattern: string) {
        if (!pattern) return
        const param = this.addParam(`${field}_search`, pattern)
        this.addClause('where', (alias) => `${withAlias(alias, field)} ILIKE {${param}:String}`)
    }

    addEqualityFilter(field: string, value: string) {
        const param = this.addParam(field, value)
        this.addClause('where', (alias) => `${withAlias(alias, field)} = {${param}:String}`)
    }

    addNotEmptyConstraint(field: string) {
        this.addClause('where', (alias) => {
            const column = withAlias(alias, field)
            return `${column} != '' AND ${column} IS NOT NULL`
        })
    }

    addStateWhitelist(states: string[], allowEmpty = false) {
        if (!states.length) return
        const param = this.addParam('states', states)
        this.addClause('where', (alias) => {
            const column = withAlias(alias, 'state')
            const base = `${column} IN {${param}:Array(String)}`
            return allowEmpty ? `(${base} OR ${column} = '')` : base
        })
    }

    addSalePriceFilter() {
        this.addClause('where', (alias) => `${withAlias(alias, 'salePrice')} > 0`)
    }

    addRawCondition(type: ClauseType, clause: ClauseFn) {
        this.addClause(type, clause)
    }

    compile() {
        const prewhere = this.renderClause(this.clauses.prewhere)
        const where = this.renderClause(this.clauses.where)

        return {
            prewhereClause: prewhere ? `PREWHERE ${prewhere}` : '',
            whereClause: where ? `WHERE ${where}` : '',
            params: { ...this.params },
        }
    }

    compileForAlias(alias: string, options?: { includePrewhere?: boolean; keyword?: 'WHERE' | 'AND' }) {
        const includePrewhere = options?.includePrewhere ?? true
        const keyword = options?.keyword || 'WHERE'
        const clauses = [
            ...(includePrewhere ? this.clauses.prewhere : []),
            ...this.clauses.where,
        ]
        const expression = this.renderClause(clauses, alias)
        if (!expression) return ''
        return `${keyword} ${expression}`
    }

    getParams() {
        return { ...this.params }
    }

    private renderClause(clauses: ClauseFn[], alias?: string) {
        return clauses
            .map((fn) => fn(alias))
            .filter(Boolean)
            .join(' AND ')
    }
}

