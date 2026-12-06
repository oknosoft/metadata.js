import {own, string} from './symbols.js';
import {camelCase, pascalCase} from '../../lib/change-case.js';

export function typeDef(utils) {

  /**
   * @summary Описание типа
   */
  class TypeDef {
    constructor({date_part, str_len, str_fix, is_ref, ...def}) {
      if(date_part) {
        def.datePart = pascalCase(date_part);
      }
      if(str_len) {
        def.strLen = str_len;
      }
      if(str_fix) {
        def.strFix = true;
      }
      Object.assign(this, def);
    }

    /**
     * @summary Среди типов есть ссылочный
     * @type {Boolean}
     */
    get isRef() {
      return this.types?.some(type => type.includes('.'));
    }

    /**
     * @summary Это JSON объект
     * @type {Boolean}
     */
    get isJson() {
      return this.types?.[0] === 'json';
    }

    /**
     * @summary Это табличная часть
     * @type {Boolean}
     */
    get isTabular() {
      return this.types?.includes('tabular');
    }

    /**
     * @summary Это вложенная структура
     * @type {Boolean}
     */
    get isStruct() {
      return this.types?.includes('struct');
    }

    /**
     * @summary Это составной тип
     * @type {Boolean}
     */
    get isComposite() {
      return this.types?.length > 1;
    }

    /**
     * @summary Этот тип не составной и ссылочный
     * @type {Boolean}
     */
    get isSingleRef() {
      return !this.isComposite && this.isRef;
    }

    /**
     * @summary Этот тип не составной и простой (строка, число, булево)
     * @type {Boolean}
     */
    get isSingleType() {
      return !this.isComposite && !this.isRef;
    }

    /**
     * @summary Проверяет вхождение типа
     * @param {String} type
     * @return {Boolean}
     */
    hasType(type) {
      for(const name of this.types) {
        if(type === name) {
          return true;
        }
        const parts = name.split('.');
        if(parts.length === 2) {
          if(type === `${parts[0]}.${parts[1]}` || type === `${parts[0]}.${camelCase(parts[1])}`) {
            return true;
          }
        }
      }
      return false;
    }

    /**
     * @summary Проброс метода поиска менеджера данных по строке типа
     * @param {String} [type] - имя или идентификатор типа
     * @return {DataManager}
     */
    mgr(type) {
      if(!type) {
        type = this.types[0]
      }
      return utils[own].md.mgr(type);
    }

    /**
     * @summary Приведение типа
     * @param res
     * @return {*}
     */
    fetchType(res) {
      const {fix, is} = utils;
      if(this.isTabular || this.isStruct || (is.dataObj(res) && this.hasType(res.className))) {
        return res;
      }
      const {types} = this;

      // для простых типов, возвращаем почти в лоб
      if(this.isSingleType) {
        if (this.datePart) {
          return fix.date(res, true);
        }
        if (this.digits) {
          return fix.number(res, true);
        }
        if (types?.[0] ==='boolean') {
          return fix.boolean(res);
        }
        return typeof res === string ? res : '';
      }

      // для простых ссылочных, тоже почти в лоб
      if(this.isSingleRef && types) {
        return this.mgr().get(res);
      }

      // для дальнейшего разбора, потребуется тип значения
      const rtype = typeof res;

      if(this.isJson) {
        // TODO: надо добиться, чтобы всегда
        if(rtype === string) {
          try {
            res = JSON.parse(res);
          }
          catch (e) {
            res = {};
          }
          return res;
        }
        return rtype === 'object' ? res : {};
      }


      // если доступны ссылочные и на входе строка
      if(this.isRef && rtype === string) {
        if(res.startsWith('\x98')) {
          return res.substring(1);
        }
        const mgr = this.mgr(res.substring(0,2));
        if(mgr && this.hasType(mgr.className)) {
          return mgr.get(res);
        }
        const parts = res.split('|');
        if(parts.length === 1) {
          if(is.guid(res) && !is.emptyGuid(res)) {
            const bid = utils.b62.encode(res);
            for(const test of types) {
              if(test.includes('.')) {
                const mgr = this.mgr(test);
                const o = mgr.byRef(`${mgr.id}${bid}`);
                if(o) {
                  // TODO:
                  return o;
                }
              }
            }
          }
          else if(this.hasType(string)) {
            return res;
          }
        }
        else if(parts.length === 2) {
          const mgr = this.mgr(parts[0]);
          if(mgr) {
            return mgr.get(parts[1]);
          }
        }
      }

      if((rtype === 'boolean' && this.hasType('boolean')) ||
        (rtype === 'number' && this.hasType('number')) ||
        (rtype === 'object' && res instanceof this.constructor)) {
        return res;
      }

      if(this.isRef) {

        if(this.digits && rtype === 'number') {
          return res;
        }

        if(this.hasOwnProperty('strLen') && !is.guid(res)) {
          return res;
        }

        // затычка
        const mgr = this.mgr(types.find(v => v.includes('.') || types?.[0]));
        if(mgr) {
          return mgr.get(res);
        }

        // const mgr = _manager.value_mgr(_obj, f, this);
        // if(mgr) {
        //   if(is.dataMgr(mgr)) {
        //     return mgr.get(res, false, false);
        //   }
        //   else {
        //     return utils.fetch_type(res, mgr);
        //   }
        // }

        if(res) {
          // управляемый лог
          //typeof utils.debug === 'function' && utils.debug([f, this, _obj]);
          return null;
        }

      }
      else if(this.datePart) {
        return fix.date(res, true);
      }
      else if(this.digits) {
        return fix.number(res, !this.hasOwnProperty('strLen'));
      }
      else if(types?.[0] == 'boolean') {
        return fix.boolean(res);
      }
      else if(types?.[0] == 'json') {
        return rtype === 'object' ? res : {};
      }
      else {
        return res;
      }
    }

    isFilled(value) {
      if(value?.empty?.()) {
        return false;
      }
      return Boolean(value);
    }

  }

  TypeDef.tabularType = new TypeDef({types: ['tabular']});

  return TypeDef;

}
